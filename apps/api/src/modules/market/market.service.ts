import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import { AppError, PEER_QUESTION_TEXT_MAX_CHARS, aokrwToString, errandRefToBytes32, explorer, formatKstDay, formatWon, kstDayStartMs, withParticle } from "@yongi/shared";
import type { ChatEvent, ConfirmCard, DealStatus, DealView, ErrandEvent, ListingView, MarketFold, MarketTerms, NotMetChoice, PeerWaitingView, PhotoRef, Reputation, WantView } from "@yongi/shared";
import type { Hex } from "viem";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { decryptText, encryptText, keyedHash } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, ErrandChangedEvent, ErrandMarketFactsQuery, PeerLineEvent, PeerTurnEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import type { ErrandRecord } from "../cards/errand-record";
import { CardsService } from "../cards/cards.service";
import { FOLD_TEXT, buildTakedownCard, foldBuyerAgreed, foldDeal, foldDone, foldFunded, foldListed, foldNewDate, foldRefundedAmount, foldSellerAgreed, rateQuestion, slotsLabelOf } from "../cards/market-cards";
import type { PeerSummary } from "../cards/market-cards";
import { ceilingText, daysLabel, daysSinceOpened } from "../cards/market-view";
import type { MarketErrandFacts, MarketStage } from "../cards/market-view";
import type { LineMeta } from "../peer/peer.repository";
import { ChainReader } from "../chain/chain-reader";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { NotificationKind } from "../notifications/notification-kinds";
import { filterLine, MASKED } from "../peer/filter-line";
import { PeerService } from "../peer/peer.service";
import type { PeerThreadFacts } from "../peer/peer-template";
import { buildPeerSummary, kindLabelOf, peerStatusOf } from "./market-peer-facts";
import type { PeerSide } from "./market-peer-facts";
import { UsersService } from "../users/users.service";
import { ESCROW_PORT, EscrowUnknownError } from "./escrow-port";
import type { EscrowCall, EscrowPort } from "./escrow-port";
import { isDemoUserId } from "../../demo-peers/roster";
import { OWNER_ASK_BUBBLE, PEER_SYSTEM_LINES, PUSH, STUCK_FUNDED_LINE, type PushCopy } from "./market-copy";
import { mentionsAmount } from "./amount-mentions";
import { agreedPriceFits } from "./market-pricing";
import { parseSlot } from "./market-slots";
import { listingHash, marketQuoteHash } from "./market-terms";
import { MarketRepository } from "./market.repository";
import type { DealRow, ListingRow, WantRow } from "./market.repository";
import { cleanPhoto } from "./photo-image";
import type { PhotoStore } from "./photo-store";

export const PHOTO_STORE = "PHOTO_STORE";
/** 물건의 지금 줄 (publishFold). `photoIds`는 그 줄 물건의 매물 사진 (첫 장이 같은 그림, DR-103). */
type FoldItem = { itemKey: string; title: string; fold: MarketFold; live?: boolean; photoIds?: readonly string[] };
export const JOBS = {
  match: "market.match",
  confirmTimeout: "deal.confirmTimeout",
  remind: "deal.remind",
  meetNow: "deal.meetNow",
  shipBy: "deal.shipBy",
  autoReceive: "deal.autoReceive",
  release: "deal.release",
  refundUnopened: "deal.refundUnopened",
  /** 만나는 날 0시(KST)에 거래 날 큰 카드를 보낸다 (DR-103) */
  dealDay: "deal.dealDay",
  /** 판매자 "못 만났어 > 다시 잡기" 48시간 뒤: 새 날이 안 잡혔으면 접고 구매자에게 환불 (Y-40) */
  notMetExpire: "deal.notMetExpire",
  /** 정산 3일 뒤 별점을 안 매겼으면 줄 끝에 "별점 남기기"를 붙인다 (DR-103) */
  rateNudge: "deal.rateNudge",
  /** 확인 기한 30분 전 푸시 한 번 (DR-111, 2026-12-11b DECISIONS 6절) */
  confirmSoon: "deal.confirmSoon",
  reconcile: "market.reconcile",
  /** 흥정 중 거래가 멈추지 않게 (차례 다시 열기, 적힌 합의, 그만둠 마저 잇기, 기한) (Y-41) */
  haggleSweep: "market.haggleSweep",
  photoCleanup: "market.photoCleanup",
} as const;

const HOUR = 3_600_000;
const DAY_MS = 24 * HOUR;
/** 한계 가격이 새어 가린 줄 (peer 거르기와 같은 글). */
const MASKED_LINE = MASKED;
export const CONFIRM_WINDOW_MS = 2 * HOUR; // 판매자 확인 2시간, 구매자 결제 2시간 (market.md)
export const SHIP_GRACE_MS = HOUR; // 건넬 기한 = 약속 시각 + 1시간
/** "다시 잡기"를 누른 뒤 새 날이 안 잡히면 이만큼 지나 거래를 접고 환불한다 (Y-40). */
export const NOT_MET_WINDOW_MS = 48 * HOUR;
/** 새 약속은 지금부터 이 뒤여야 한다 (양쪽이 알림을 보고 준비할 시간). */
export const RESCHEDULE_MIN_LEAD_MS = 2 * HOUR;
/** 한 거래에서 새 날을 잡을 수 있는 횟수 (에스크로 MAX_RESCHEDULES와 같다). */
export const MAX_RESCHEDULES = 2;
/** 새 약속의 건넬 기한은 지금부터 이 안이어야 한다: 컨트랙트 상한 30일에서 하루를 뺀 여유 (서버와 체인 시계가 어긋나도 BadTerms가 나지 않게). */
const RESCHEDULE_MAX_AHEAD_MS = 29 * 24 * HOUR;
export const AUTO_RECEIVE_MS = HOUR; // 건넸어 뒤 1시간 동안 구매자가 아무것도 안 누르면 받음
/** 판매자가 이 시간 안에 답하지 않은 물음은 닫힌 것으로 본다 (24시간). */
export const OWNER_QUESTION_TTL_MS = 24 * HOUR;
/**
 * 인용 카드와 답 보내기가 물음을 가리키는 값 = 거래 id + "." + 물음이 열린 때(밀리초). 거래 id만으로는 그 사이 새로 열린 물음과 구별되지 않아서 열린 때를 함께 둔다.
 * 열린 때가 맞아야만 닫힌다 (옛 카드의 답이 새 물음에 가지 않는다).
 */
export const ownerQuestionId = (dealId: string, atMs: number): string => dealId + "." + atMs;
function parseOwnerQuestionId(questionId: string): { dealId: string; at: number } | undefined {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,15})$/i.exec(questionId);
  return m === null ? undefined : { dealId: m[1] as string, at: Number(m[2]) };
}
/** 판매자에게 묻지 않는 물음: 가격, 한계, 흥정, 연락처. 판매자 한계 가격이나 연락처를 구매자 쪽 말로 끌어내는 길을 열지 않는다. */
const OWNER_FORBIDDEN_TOPIC = /가격|얼마에|얼마예|얼마인|얼마까지|깎|네고|흥정|최저가|최고가|할인|에누리|\d\s*(원|만\s*원)|연락|전화|카톡|계좌|문자|메일|링크/;
export const HOLD_MS = 3 * 24 * HOUR; // 받은 뒤 3일 이의 기간
export const RATE_NUDGE_MS = 3 * 24 * HOUR; // 정산 뒤 이만큼 별점이 없으면 줄 끝에 "별점 남기기" (DR-103)
export const MEET_REMIND_MS = 30 * 60_000; // 약속 30분 전 푸시
export const CONFIRM_SOON_MS = 30 * 60_000; // 확인 기한 30분 전 푸시 (DR-111)
/** 에스크로를 열 때 건넬 기한이 이만큼은 남아 있어야 한다 (모자라면 열지 않고 접는다). */
export const FUND_MARGIN_MS = 30 * 60_000;
/** 약속 시각은 지금부터 이 뒤여야 한다: 판매자 확인 2시간 + 구매자 결제 2시간이 다 지나도 건넬 기한(약속 + 1시간)이 남게. */
export const MIN_LEAD_MS = 2 * CONFIRM_WINDOW_MS + SHIP_GRACE_MS;
/** 열지 않은 결제를 구매자에게 돌릴 수 있게 되는 때 (escrow.md refundUnopened: 결제 7일 뒤). */
export const REFUND_UNOPENED_AFTER_MS = 7 * 24 * HOUR;
const RECENT_FAILED_MS = 9 * 24 * HOUR; // 접힌 거래의 늦은 결제를 이 기간 동안 찾는다
const MAX_SHIP_AHEAD_MS = 30 * 24 * HOUR;
/** 거래 상태의 순서: 체인(에스크로) 상태 숫자와 같다 (0 열기 전, 1 Funded, 2 Shipped, 3 Received, 4 Disputed, 5 Released, 6 Refunded). */
const errText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const RANK: Readonly<Record<string, number>> = { seller_agreed: 0, funded: 1, handed: 2, received: 3, disputed: 4, released: 5, refunded: 6 }; // 에스크로 open이 받는 shipBy 상한 (30일)
const MAX_PHOTOS = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 하루에 새로 만들 수 있는 매물, 구하기 수 (한계 가격을 바꿔 가며 떠보는 길을 좁힌다, Q-43). */
export const MAX_DRAFTS_PER_DAY = 10;
/** 한 매물이 하루에 시도할 수 있는 거래 수. */
export const MAX_DEALS_PER_LISTING_PER_DAY = 5;
/** 한 사람이 한 시간에 올릴 수 있는 사진 수. */
export const MAX_PHOTOS_PER_HOUR = 30;
/** 올린 지 이 시간이 지나도 어디에도 안 붙은 사진은 지운다. */
export const ORPHAN_PHOTO_AFTER_MS = 24 * 3_600_000;
/** 가격 상한: 에스크로 금액은 uint128이다. 1조원(10^30 aokrw)이면 충분하다. */
export const MAX_PRICE_AOKRW = 10n ** 30n;
const PHOTO_URL_TTL_SEC = 300;

type Side = "seller" | "buyer";
/**
 * 용이끼리 흥정 (Y-41). 값은 이 셋으로만 움직인다 (agent 도구 peer_offer, peer_accept, peer_walk_away). 돈, 카드, 전화를 움직이지 않는다:
 * 받아들임은 지금까지와 같은 성사 길(propose: 판매자 "이대로 팔래" 카드)로 이어질 뿐이다. `message`는 용이의 짧은 말 (걸러서 적힌다).
 */
export type HaggleAction = { kind: "offer"; priceAokrw: bigint; message: string } | { kind: "accept"; message: string } | { kind: "walk"; message: string };
/** 흥정 검사의 결과. 거절 글은 그 쪽이 이미 아는 것(자기 한계 가격이 있다는 것)만 말한다: 한계 값도 상대 값도 넣지 않는다. */
export type HaggleCheck = { ok: true; settlesAt?: bigint } | { ok: false; error: string; message: string };
/** 흥정 차례에 모델에게 주는 사실: 자기 쪽 한계 가격(프롬프트에만), 공개 가격, 서로의 마지막 제시가. 상대 한계 가격은 없다. */
export type HaggleFacts = { limitAokrw: bigint; priceShownAokrw: bigint; mineAokrw?: bigint; theirsAokrw?: bigint };
/**
 * 용이끼리 이야기가 이 줄 수를 넘으면 서버가 "가격이 안 맞았어요"로 접는다 (Y-41 안전망: 두 모델이 끝없이 도는 것만 막는다, 흥정 횟수 제한이 아니다).
 */
export const HAGGLE_MAX_LINES = 40;
/** 흥정 차례가 이만큼 잡혀 있으면 죽은 차례로 보고 다른 차례가 가져갈 수 있다 (모델 한 차례는 보통 1분 안). */
export const HAGGLE_TURN_STALE_MS = 5 * 60_000;
/** 돌고 있는 차례 없이 마지막 차례 시작에서 이만큼 지나면 흥정 정리 작업이 차례를 다시 연다. */
export const HAGGLE_IDLE_MS = 3 * 60_000;
/** 짝이 된 뒤 흥정 전체 기한. 넘으면 "기한이 지났어요"로 접는다. */
export const HAGGLE_DEADLINE_MS = 2 * 3_600_000;
/** 잇달아 이만큼 모델 오류로 끝난 흥정은 "기한이 지났어요"로 접는다 (값 때문이 아니다). */
export const HAGGLE_MAX_ERRORS = 3;
type Ctx = { deal: DealRow; listing: ListingRow; want: WantRow; seller: ErrandRecord; buyer: ErrandRecord };

export type ListingDraftInput = { title: string; body: string; photoIds: string[]; priceShownAokrw: bigint; floorAokrw: bigint; area: string; slots: string[]; category: string };
export type WantDraftInput = { summary: string; conditions: string[]; ceilingAokrw: bigint; area: string; category: string };

/** 새 날을 잡은 횟수에 따른 작업, 알림 키의 꼬리 (첫 약속은 옛 키 그대로). */
const roundTail = (round: number): string => (round === 0 ? "" : ":r" + String(round));

/** 제목 비교용 (저장 때의 한 줄 정리 뒤에 부른다): 유니코드 NFC, 대소문자와 모든 공백 차이를 없앤다. */
export const normalizeTitle = (title: string): string => title.normalize("NFC").toLowerCase().replace(/\s+/g, "");

/** 판매 심부름의 중고 사정 (모델이 읽는 사실 글). */
function sellFact(listing: string, deal: string | undefined): string {
  if (listing === "draft") return "초안이다. 사용자가 카드에서 올려 줘를 아직 누르지 않았다 (매물은 아직 안 열렸다)";
  if (listing === "withdrawn") return "매물을 내렸다";
  if (listing === "sold") return "팔렸다";
  if (listing === "listed") return "매물이 열려 있다. 사는 사람을 찾는 중이다";
  switch (deal) {
    case "proposed":
      return "사려는 사람의 용이와 이야기를 마쳤고 가격이 맞았다. 사용자가 이대로 팔래를 누르기를 기다린다";
    case "seller_agreed":
      return "사용자가 이대로 팔래를 눌렀다. 구매자가 결제하기를 기다린다";
    case undefined:
    case "matched":
      return "사려는 사람의 용이와 이야기 중이다";
    default:
      return "거래가 진행 중이다 (" + deal + ")";
  }
}

/** 구매 심부름의 중고 사정. */
function wantFact(want: string, deal: string | undefined): string {
  if (want === "draft") return "초안이다. 사용자가 카드에서 걸어 둬를 아직 누르지 않았다 (구하기는 아직 안 걸렸다)";
  if (want === "withdrawn") return "구하기를 내렸다";
  if (want === "bought") return "샀다";
  if (want === "wanting") return "구하기가 걸려 있다. 파는 사람을 찾는 중이다";
  switch (deal) {
    case "proposed":
      return "파는 사람의 용이와 이야기를 마쳤다. 판매자가 확인하기를 기다린다";
    case "seller_agreed":
      return "판매자가 확인했다. 사용자가 결제하기를 기다린다";
    case undefined:
    case "matched":
      return "파는 사람의 용이와 이야기 중이다";
    default:
      return "거래가 진행 중이다 (" + deal + ")";
  }
}

/** 한계 가격을 봉하는 키: 서버 비밀에서 쓰임 이름으로 따로 뽑는다 (HMAC 도메인 분리, 다른 암호화 값과 키가 겹치지 않는다). */
const sealKey = (config: AppConfig): string => keyedHash(config.phoneEncKey, "market-limit", "seal");
const tokens = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2);

/**
 * market: 중고 팔기, 구하기 (docs/wiki/tech/server/modules/market.md). 한계 가격(최저가, 최고가)은 암호화해 저장하고 priceFor 하나만 본다.
 * 에스크로 상태 바꾸기는 운영자 키가 대신 보낸다(EscrowPort). 돈은 서버 계정이 쥐지 않는다 (에스크로 컨트랙트가 쥔다).
 */
@Injectable()
export class MarketService implements OnModuleInit {
  private readonly logger = new Logger("Market");

  constructor(
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(PeerService) protected readonly peer: PeerService,
    @Inject(MarketRepository) private readonly repo: MarketRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(ESCROW_PORT) private readonly escrow: EscrowPort,
    @Inject(PHOTO_STORE) private readonly photos: PhotoStore | null,
  ) {}

  onModuleInit(): void {
    this.peer.register({
      id: "market",
      kinds: ["sell", "buy"],
      counterpart: "match",
      consent: "매물 올려 줘, 구하기 걸어 둬",
      shareable: ["photos", "title", "body", "area", "slots"],
      secrets: ["floor", "ceiling"],
      agreement: "판매자 확인 다음 구매자 결제, 각 2시간",
      money: "escrow",
      afterwards: "3일 이의, 별점",
      reputationOf: (userId) => this.reputation(userId),
      participantsOf: (dealId) => this.participantsOf(dealId),
      threadRefsOf: (userId) => this.peerThreadRefs(userId),
      factsOf: (dealId, viewerUserId) => this.peerFacts(dealId, viewerUserId),
      waitingOf: (userId) => this.waitingOf(userId),
    });
    this.jobs.register(JOBS.match, async () => void (await this.runMatch()), { cron: "* * * * *" });
    this.jobs.register(JOBS.confirmTimeout, async (p: { dealId: string; stage: Side }) => this.onConfirmTimeout(p.dealId, p.stage), { retryLimit: 0 });
    // round = 그 작업을 건 때의 새 날 횟수. 새 날을 잡으면 옛 약속의 작업이 남아 있어도 건너뛴다 (없으면 0)
    this.jobs.register(JOBS.remind, async (p: { dealId: string; round?: number }) => this.onRemind(p.dealId, p.round ?? 0), { retryLimit: 0 });
    this.jobs.register(JOBS.meetNow, async (p: { dealId: string; round?: number }) => this.onMeetNow(p.dealId, p.round ?? 0), { retryLimit: 0 });
    this.jobs.register(JOBS.dealDay, async (p: { dealId: string; round?: number }) => this.onDealDay(p.dealId, p.round ?? 0), { retryLimit: 0 });
    this.jobs.register(JOBS.notMetExpire, async (p: { dealId: string }) => this.onNotMetExpire(p.dealId), { retryLimit: 0 });
    this.jobs.register(JOBS.rateNudge, async (p: { dealId: string }) => this.onRateNudge(p.dealId), { retryLimit: 0 });
    this.jobs.register(JOBS.confirmSoon, async (p: { dealId: string; stage: Side }) => this.onConfirmSoon(p.dealId, p.stage), { retryLimit: 0 });
    this.jobs.register(JOBS.shipBy, async (p: { dealId: string }) => this.onShipBy(p.dealId), { retryLimit: 0 });
    this.jobs.register(JOBS.autoReceive, async (p: { dealId: string }) => this.onAutoReceive(p.dealId), { retryLimit: 0 });
    this.jobs.register(JOBS.release, async (p: { dealId: string }) => this.onRelease(p.dealId), { retryLimit: 0 });
    this.jobs.register(JOBS.refundUnopened, async (p: { dealId: string }) => this.onRefundUnopened(p.dealId), { retryLimit: 0 });
    this.jobs.register(JOBS.reconcile, async () => this.runReconcile(), { cron: "*/5 * * * *" });
    this.jobs.register(JOBS.haggleSweep, async () => this.runHaggleSweep(), { cron: "* * * * *" });
    this.jobs.register(JOBS.photoCleanup, async () => void (await this.cleanOrphanPhotos()), { cron: "17 * * * *" });
  }

  // ============================================================ 평판, 보기
  async reputation(userId: string): Promise<Reputation> {
    const r = await this.repo.reputationOf(userId);
    return { deals: r.deals, stars: r.avg === null ? null : Math.round(r.avg * 10) / 10, noShows: r.noShows, verified: false };
  }

  /** 본인 인증 표시는 peer.peerView가 신원 상태로 덮어쓴다. 내 평판 화면은 신원 상태를 같이 본다. */
  async myReputation(userId: string): Promise<Reputation> {
    const me = await this.users.getMe(userId);
    return { ...(await this.reputation(userId)), verified: me.identity.verified };
  }

  async hasOpenDeal(userId: string): Promise<boolean> {
    return await this.repo.hasOpenDeal(userId);
  }

  private async photoRefs(ids: readonly string[]): Promise<PhotoRef[]> {
    if (this.photos === null || ids.length === 0) return [];
    const rows = await this.repo.photosByIds(ids);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out: PhotoRef[] = [];
    for (const id of ids) {
      const r = byId.get(id);
      if (r !== undefined) out.push({ id: r.id, url: this.photos.signedUrl(r.objectKey, PHOTO_URL_TTL_SEC, this.clock.nowMs()), w: r.w, h: r.h });
    }
    return out;
  }

  /**
   * 저장된 대화 사건 속 매물 사진 주소를 새로 서명한다 (DR-103): 서명 주소는 5분만 살아 있어 기록에 저장된 것은 곧 못 쓴다.
   * 진행 카드의 `thumb`, 확인 카드의 `market.thumb`와 `market.photos`가 대상이고 사진 id로 다시 읽는다. 사진을 지웠거나 저장소가 없으면 그 값은 그대로 둔다 (앱이 이미지 실패를 아이콘 상자로 받는다).
   */
  async resignPhotoUrls<T extends { type: string }>(stored: T): Promise<T> {
    const event = stored as unknown as ChatEvent;
    const live = event.type === "live_card" ? event.live : undefined;
    const card = event.type === "confirm_card" ? event.card : undefined;
    const refs: PhotoRef[] = [...(live?.thumb === undefined ? [] : [live.thumb]), ...(card?.market?.thumb === undefined ? [] : [card.market.thumb]), ...(card?.market?.photos ?? [])];
    if (refs.length === 0 || this.photos === null) return stored;
    const fresh = new Map((await this.photoRefs(refs.map((r) => r.id))).map((r) => [r.id, r]));
    const swap = (r: PhotoRef): PhotoRef => fresh.get(r.id) ?? r;
    if (live?.thumb !== undefined) return { ...stored, live: { ...live, thumb: swap(live.thumb) } };
    if (card?.market !== undefined) {
      const m = card.market;
      return { ...stored, card: { ...card, market: { ...m, ...(m.thumb === undefined ? {} : { thumb: swap(m.thumb) }), ...(m.photos === undefined ? {} : { photos: m.photos.map(swap) }) } } };
    }
    return stored;
  }

  private listingStatus(s: string): ListingView["status"] {
    return (["draft", "listed", "matched", "sold", "withdrawn"].includes(s) ? s : "draft") as ListingView["status"];
  }

  async listingView(row: ListingRow, viewerUserId?: string): Promise<ListingView> {
    return {
      id: row.id,
      errandId: row.errandId,
      title: row.title,
      body: row.body,
      photos: await this.photoRefs(row.photoIds as string[]),
      priceShown: aokrwToString(row.priceShown),
      area: row.area,
      slots: row.slotsJson as string[],
      status: this.listingStatus(row.status),
      ...(viewerUserId === row.userId ? { floorSet: true } : {}),
    };
  }

  wantView(row: WantRow): WantView {
    return {
      id: row.id,
      errandId: row.errandId,
      summary: row.summary,
      conditions: row.conditionsJson as string[],
      area: row.area,
      status: (["draft", "wanting", "matched", "bought", "withdrawn"].includes(row.status) ? row.status : "draft") as WantView["status"],
    };
  }

  async getListing(userId: string, id: string): Promise<ListingView> {
    const row = await this.repo.listing(id);
    if (row === undefined) throw new AppError("NOT_FOUND", "매물이 없다");
    // 남의 매물은 거래 상대(진행 중 거래의 구매자)만 본다. 한계 가격은 어떤 경우에도 없다.
    if (row.userId !== userId && !(await this.isDealPeerOfListing(userId, row.id))) throw new AppError("NOT_FOUND", "매물이 없다");
    return await this.listingView(row, userId);
  }

  private async isDealPeerOfListing(userId: string, listingId: string): Promise<boolean> {
    const mine = await this.repo.wantsOfUser(userId);
    for (const w of mine) {
      const deal = await this.repo.dealsOfErrands([w.errandId]);
      if (deal.some((d) => d.listingId === listingId && d.status !== "failed" && d.status !== "refunded")) return true;
    }
    return false;
  }

  /**
   * 같은 제목의 매물이 이미 있나 (draft_listing이 같은 카드를 또 만들지 않게 본다). 읽기만 한다.
   * - `draft`: 같은 제목의 초안이 있고 그 심부름이 아직 확인을 기다린다 (카드의 올려 줘를 아직 안 눌렀다). 그만둔 초안(심부름이 접힘)은 세지 않는다.
   * - `open`: 같은 제목의 매물이 열려 있거나(listed) 짝과 이야기 중이다(matched).
   * 내린(withdrawn), 팔린(sold) 매물은 세지 않는다: 같은 물건을 다시 올리는 것은 새 매물이다. 제목은 저장 때와 같은 한 줄 정리를 한 글을 받아 NFC, 대소문자, 공백 차이를 없애고 비교한다 (normalizeTitle).
   */
  async findSameTitleListing(userId: string, title: string): Promise<{ state: "draft" | "open"; errandId: string; listingId: string } | undefined> {
    const key = normalizeTitle(title);
    if (key === "") return undefined;
    for (const l of await this.repo.listingsOfUser(userId)) {
      if (normalizeTitle(l.title) !== key) continue;
      if (l.status === "listed" || l.status === "matched") return { state: "open", errandId: l.errandId, listingId: l.id };
      if (l.status === "draft" && (await this.errands.find(l.errandId))?.status === "awaiting_confirm") return { state: "draft", errandId: l.errandId, listingId: l.id };
    }
    return undefined;
  }

  /**
   * 사용자의 판매, 구매 심부름이 중고에서 지금 어디까지 왔는지 짧은 사실 글로 (모델이 "올라갔나"를 맞게 답하게, list_errands가 쓴다). 읽기만 한다.
   * 심부름 상태(waiting_external)만으로는 초안인지 열렸는지 모른다: 매물, 구하기, 거래 상태에서 만든다. 한계 가격은 없다.
   */
  async stateFacts(userId: string, errandIds: readonly string[]): Promise<Map<string, { item: string; fact: string }>> {
    const wanted = new Set(errandIds);
    const out = new Map<string, { item: string; fact: string }>();
    if (wanted.size === 0) return out;
    const ls = (await this.repo.listingsOfUser(userId)).filter((l) => wanted.has(l.errandId));
    const ws = (await this.repo.wantsOfUser(userId)).filter((w) => wanted.has(w.errandId));
    const deals = await this.repo.dealsOfErrands([...ls.map((l) => l.errandId), ...ws.map((w) => w.errandId)]);
    const dealOf = (errandId: string, side: "seller" | "buyer"): DealRow | undefined =>
      deals.filter((d) => (side === "seller" ? d.sellerErrandId : d.buyerErrandId) === errandId && !["failed", "refunded"].includes(d.status)).at(0);
    for (const l of ls) out.set(l.errandId, { item: l.title, fact: sellFact(l.status, dealOf(l.errandId, "seller")?.status) });
    for (const w of ws) out.set(w.errandId, { item: w.summary, fact: wantFact(w.status, dealOf(w.errandId, "buyer")?.status) });
    return out;
  }

  /**
   * 사용자가 직접 올렸고 아직 어느 매물에도 쓰지 않은 사진 id (올린 순서). agent가 매물 초안의 사진을 모델이 준 id가 아니라 이 목록에서만 고르게 한다.
   * 내린(withdrawn) 매물의 사진은 다시 쓸 수 있다.
   */
  async unusedPhotoIds(userId: string): Promise<string[]> {
    const used = new Set((await this.repo.listingsOfUser(userId)).filter((l) => l.status !== "withdrawn").flatMap((l) => l.photoIds as string[]));
    return (await this.repo.photosOfUser(userId))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((p) => p.id)
      .filter((id) => !used.has(id));
  }

  async mine(userId: string): Promise<{ listings: ListingView[]; wants: WantView[]; deals: DealView[] }> {
    const ls = await this.repo.listingsOfUser(userId);
    const ws = await this.repo.wantsOfUser(userId);
    const deals = await this.repo.dealsOfErrands([...ls.map((l) => l.errandId), ...ws.map((w) => w.errandId)]);
    const views: DealView[] = [];
    for (const d of deals) views.push(await this.dealView(userId, d));
    return { listings: await Promise.all(ls.map((l) => this.listingView(l, userId))), wants: ws.map((w) => this.wantView(w)), deals: views };
  }

  /**
   * 흥정 중(matched)은 앱에 "proposed"로 보인다 (shared의 DealStatus에 matched가 없다, 이 레인에서 shared는 바꾸지 않았다).
   * 흥정 중 거래에는 아직 값(price)이 없다: 앱이 proposed 거래의 값을 쓰는 화면이면 확인이 필요하다 (Y-41 리뷰 메모).
   */
  private dealStatus(s: string): DealStatus {
    return (s === "matched" ? "proposed" : s) as DealStatus;
  }

  async dealView(userId: string, deal: DealRow): Promise<DealView> {
    const ctx = await this.ctx(deal);
    const role: Side = ctx.seller.userId === userId ? "seller" : "buyer";
    if (ctx.seller.userId !== userId && ctx.buyer.userId !== userId) throw new AppError("NOT_FOUND", "거래가 없다");
    const otherUser = role === "seller" ? ctx.buyer.userId : ctx.seller.userId;
    const myErrand = role === "seller" ? ctx.seller.id : ctx.buyer.id;
    const thread = await this.peer.threadByRef("market", deal.id);
    const proposed = deal.status !== "matched" && deal.status !== "failed";
    return {
      id: deal.id,
      role,
      status: this.dealStatus(deal.status),
      listing: await this.listingView(ctx.listing, userId),
      peer: await this.peer.peerView(otherUser, "market"),
      peerRef: await this.peer.peerRefFor(userId, otherUser, deal.id),
      errandId: myErrand,
      // 가격, 약속은 성사(proposed) 뒤에만
      ...(proposed && deal.price !== null ? { price: aokrwToString(deal.price) } : {}),
      ...(proposed && deal.meetAt !== null ? { meetAt: deal.meetAt.getTime() } : {}),
      ...(proposed && deal.place !== null ? { place: deal.place } : {}),
      ...(deal.holdEndsAt === null ? {} : { holdEndsAt: deal.holdEndsAt.getTime() }),
      rescheduleCount: deal.rescheduleCount,
      lines: thread === undefined ? [] : await this.peer.lines(thread.id, myErrand),
      ...(await this.rateParts(userId, deal, otherUser)),
    };
  }

  /** 정산이 끝난 거래의 별점 물음과 내가 준 별점 (서버가 기억한다, DR-103). 정산 전에는 없다. */
  private async rateParts(userId: string, deal: DealRow, otherUser: string): Promise<{ rateFor?: string; myRating?: number }> {
    if (deal.status !== "released") return {};
    const [mine, peer] = await Promise.all([this.repo.ratingFrom(deal.id, userId), this.peer.peerView(otherUser, "market")]);
    return { rateFor: rateQuestion(peer.yongiName), ...(mine === undefined ? {} : { myRating: mine }) };
  }

  async getDeal(userId: string, dealId: string): Promise<DealView> {
    const deal = await this.mustDeal(dealId);
    return await this.dealView(userId, deal);
  }

  // ============================================================ 사진
  /** 사진 저장소 설정(PHOTO_STORE_*)이 없으면 분명히 거절한다. 위치 정보를 지운 바이트만 올린다. */
  async uploadPhoto(userId: string, file: Uint8Array): Promise<PhotoRef> {
    if (this.photos === null) {
      this.logger.error("사진 저장소 설정 없음: PHOTO_STORE_ENDPOINT, PHOTO_STORE_BUCKET, PHOTO_STORE_ACCESS_KEY, PHOTO_STORE_SECRET_KEY");
      throw new AppError("INTERNAL", "사진 저장소 설정이 없다 (PHOTO_STORE_*)");
    }
    if ((await this.repo.countPhotosSince(userId, new Date(this.clock.nowMs() - HOUR))) >= MAX_PHOTOS_PER_HOUR) throw new AppError("MARKET_PHOTO_INVALID", "한 시간에 올릴 수 있는 사진 수를 넘었다");
    const clean = cleanPhoto(file);
    const id = uuidv7();
    const objectKey = "market/" + id + (clean.type === "jpeg" ? ".jpg" : ".png");
    await this.photos.put(objectKey, clean.bytes, clean.contentType);
    await this.repo.insertPhoto({ id, userId, objectKey, w: clean.width, h: clean.height, createdAt: new Date(this.clock.nowMs()) });
    return { id, url: this.photos.signedUrl(objectKey, PHOTO_URL_TTL_SEC, this.clock.nowMs()), w: clean.width, h: clean.height };
  }

  private async assertOwnPhotos(userId: string, ids: readonly string[], min: number): Promise<void> {
    if (ids.length < min) throw new AppError("MARKET_PHOTO_INVALID", "사진이 한 장 이상 있어야 한다");
    if (ids.length > MAX_PHOTOS) throw new AppError("MARKET_PHOTO_INVALID", "사진은 10장까지다");
    if (new Set(ids).size !== ids.length) throw new AppError("MARKET_PHOTO_INVALID", "같은 사진이 두 번 있다");
    if (ids.some((id) => !UUID.test(id))) throw new AppError("MARKET_PHOTO_INVALID", "사진 id가 맞지 않는다"); // 앱이 보낸 값이라 DB에 묻기 전에 걸러 500을 막는다
    const rows = await this.repo.photosByIds(ids);
    if (rows.length !== ids.length || rows.some((r) => r.userId !== userId)) throw new AppError("MARKET_PHOTO_INVALID", "내가 올린 사진이 아니다");
  }

  /** 올린 지 오래됐는데 어느 매물, 이의에도 안 붙은 사진을 저장소와 DB에서 지운다 (올리다 만 초안의 찌꺼기). 지운 수를 돌려준다. */
  async cleanOrphanPhotos(): Promise<number> {
    const orphans = await this.repo.orphanPhotos(new Date(this.clock.nowMs() - ORPHAN_PHOTO_AFTER_MS));
    for (const p of orphans) {
      if (this.photos !== null) await this.photos.delete(p.objectKey);
      await this.repo.deletePhoto(p.id);
    }
    return orphans.length;
  }

  // ============================================================ 초안, 열기, 내리기 (에이전트 도구와 errand-actions가 부른다)
  private async mustErrand(errandId: string): Promise<ErrandRecord> {
    const e = await this.errands.find(errandId);
    if (e === null) throw new AppError("NOT_FOUND", "심부름이 없다");
    return e;
  }

  private seal(amount: bigint): string {
    return encryptText(sealKey(this.config), amount.toString(10));
  }

  private unseal(sealed: string): bigint {
    return BigInt(decryptText(sealKey(this.config), sealed));
  }

  /** 상대 사람과 상대 용이(LLM)에게 보여 줄 글에 연락처, 링크, 계좌가 없어야 한다. 있으면 초안을 받지 않는다. */
  private assertNoContact(fields: readonly string[]): void {
    if (fields.some((f) => this.peer.filterLine(f).filtered)) throw new AppError("VALIDATION", "전화번호, 링크, 계좌, 메신저 아이디는 글에 넣을 수 없다");
  }

  /**
   * 만날 시각은 시차가 있는 ISO 날짜 글만 받는다(시차가 없으면 한국 시간으로 읽는다, market-slots.ts). 자유 글에 연락처를 숨기지 못하고,
   * 서버 시간대에 따라 값이 달라지지도 않는다. 날짜 꼴이 아닌 글은 연락처 검사를 먼저 거쳐 거절한다.
   */
  private assertSlots(slots: readonly string[]): void {
    const bad = slots.filter((s) => s.length > 40 || parseSlot(s) === null);
    if (bad.length === 0) return;
    this.assertNoContact(bad);
    throw new AppError("VALIDATION", "만날 시각은 날짜 글(2026-12-04T19:00, 시차가 없으면 한국 시간)이어야 한다");
  }

  async createListingDraft(userId: string, errandId: string, input: ListingDraftInput): Promise<ListingRow> {
    const errand = await this.mustErrand(errandId);
    if (errand.userId !== userId || errand.kind !== "sell") throw new AppError("FORBIDDEN", "내 판매 심부름이 아니다");
    if (input.title.trim() === "") throw new AppError("VALIDATION", "제목이 비었다");
    if (input.priceShownAokrw <= 0n || input.floorAokrw <= 0n) throw new AppError("VALIDATION", "가격은 0보다 커야 한다");
    if (input.floorAokrw > input.priceShownAokrw) throw new AppError("VALIDATION", "최저가가 보여 줄 가격보다 높다");
    if (input.priceShownAokrw > MAX_PRICE_AOKRW) throw new AppError("VALIDATION", "가격이 너무 크다");
    this.assertNoContact([input.title, input.body, input.area, input.category]);
    this.assertSlots(input.slots);
    if ((await this.repo.countListingsSince(userId, new Date(this.clock.nowMs() - DAY_MS))) >= MAX_DRAFTS_PER_DAY) throw new AppError("VALIDATION", "하루에 올릴 수 있는 매물 수를 넘었다");
    // 사진 0장 초안도 만든다 (DR-89): 올리기(open)에서 1장 이상을 요구한다
    await this.assertOwnPhotos(userId, input.photoIds, 0);
    return await this.repo.insertListing({
      id: uuidv7(),
      userId,
      errandId,
      title: input.title.trim(),
      body: input.body.trim(),
      photoIds: input.photoIds,
      priceShown: input.priceShownAokrw,
      floorEnc: this.seal(input.floorAokrw),
      area: input.area.trim(),
      slotsJson: input.slots,
      category: input.category.trim(),
      status: "draft",
      createdAt: new Date(this.clock.nowMs()),
    });
  }

  async createWantDraft(userId: string, errandId: string, input: WantDraftInput): Promise<WantRow> {
    const errand = await this.mustErrand(errandId);
    if (errand.userId !== userId || errand.kind !== "buy") throw new AppError("FORBIDDEN", "내 구매 심부름이 아니다");
    if (input.summary.trim() === "") throw new AppError("VALIDATION", "찾는 것이 비었다");
    if (input.ceilingAokrw <= 0n) throw new AppError("VALIDATION", "최고가는 0보다 커야 한다");
    if (input.ceilingAokrw > MAX_PRICE_AOKRW) throw new AppError("VALIDATION", "가격이 너무 크다");
    this.assertNoContact([input.summary, ...input.conditions, input.area, input.category]);
    if ((await this.repo.countWantsSince(userId, new Date(this.clock.nowMs() - DAY_MS))) >= MAX_DRAFTS_PER_DAY) throw new AppError("VALIDATION", "하루에 걸 수 있는 구하기 수를 넘었다");
    return await this.repo.insertWant({
      id: uuidv7(),
      userId,
      errandId,
      summary: input.summary.trim(),
      conditionsJson: input.conditions,
      ceilingEnc: this.seal(input.ceilingAokrw),
      area: input.area.trim(),
      category: input.category.trim(),
      status: "draft",
      createdAt: new Date(this.clock.nowMs()),
    });
  }

  /** 초안 카드 (매물 초안, 구하기). 한계 가격 줄은 본인 카드에만 있다. */
  async draftCard(errandId: string, opts: { fromChatPhotos?: number; revised?: boolean } = {}) {
    const errand = await this.mustErrand(errandId);
    if (errand.kind === "sell") {
      const l = await this.repo.listingByErrand(errandId);
      if (l === undefined) throw new AppError("NOT_FOUND", "매물 초안이 없다");
      return await this.cards.sellDraftCard(errand, l.id, {
        photos: await this.photoRefs(l.photoIds as string[]),
        title: l.title,
        body: l.body,
        priceShownAokrw: l.priceShown,
        floorAokrw: this.unseal(l.floorEnc),
        area: l.area,
        slotsLabel: slotsLabelOf(l.slotsJson as string[]),
        ...(opts.fromChatPhotos !== undefined && opts.fromChatPhotos > 0 ? { fromChatPhotos: opts.revised === true ? Math.min(opts.fromChatPhotos, (l.photoIds as string[]).length) : opts.fromChatPhotos } : {}),
        ...(opts.revised === true ? { revised: true } : {}),
      });
    }
    const w = await this.repo.wantByErrand(errandId);
    if (w === undefined) throw new AppError("NOT_FOUND", "구하기 초안이 없다");
    return await this.cards.wantDraftCard(errand, w.id, { summary: w.summary, conditions: w.conditionsJson as string[], ceilingAokrw: this.unseal(w.ceilingEnc), area: w.area });
  }

  /**
   * 돈 없는 확인(action 'peer') 토큰이 묶는 내용 참조: `cards.peerPayloadHash(errand, ref)`의 ref.
   * 판매 심부름에 성사 제안이 와 있으면 거래 id, 아니면 매물 id. 구매 심부름의 초안은 구하기 id (성사 결제 카드는 pay라 여기를 안 쓴다).
   */
  async peerRef(errandId: string): Promise<string> {
    const errand = await this.mustErrand(errandId);
    if (errand.kind === "sell") {
      const deal = await this.repo.dealBySellerErrand(errandId);
      if (deal !== undefined && deal.status === "proposed") return deal.id;
      const l = await this.repo.listingByErrand(errandId);
      if (l === undefined) throw new AppError("NOT_FOUND", "매물 초안이 없다");
      return l.id;
    }
    const w = await this.repo.wantByErrand(errandId);
    if (w === undefined) throw new AppError("NOT_FOUND", "구하기 초안이 없다");
    return w.id;
  }

  /** errand-actions의 peer 확인 한 길: 판매 심부름에 성사 제안이 있으면 "이대로 팔래"(agree), 아니면 "올려 줘", "걸어 둬"(open). */
  async confirmPeer(errandId: string, photoIds?: string[]): Promise<void> {
    const errand = await this.mustErrand(errandId);
    const deal = errand.kind === "sell" ? await this.repo.dealBySellerErrand(errandId) : undefined;
    if (deal !== undefined && deal.status === "proposed") return await this.agree(errandId);
    await this.open(errandId, photoIds);
  }

  /**
   * 매물 초안 "올려 줘" 앞 검사 (확인 토큰을 쓰기 전에 부른다, DR-89): 초안이 가진 사진과 카드에서 올린 사진(`extra`)을 합친 최종 목록.
   * 합쳐서 0장이면 `MARKET_PHOTO_REQUIRED` (토큰은 그대로 남는다: 사진을 넣고 같은 카드를 다시 누른다). 내 사진이 아니거나 10장을 넘으면 `MARKET_PHOTO_INVALID`.
   * 초안이 아닌 경우(성사 제안, 이미 열림, 구매 심부름)는 undefined: 사진을 건드리지 않는다.
   */
  async photosToOpen(errandId: string, extra: readonly string[] | undefined): Promise<string[] | undefined> {
    const errand = await this.mustErrand(errandId);
    if (errand.kind !== "sell") return undefined;
    const deal = await this.repo.dealBySellerErrand(errandId);
    if (deal !== undefined && deal.status === "proposed") return undefined;
    const l = await this.repo.listingByErrand(errandId);
    if (l === undefined || l.status !== "draft") return undefined;
    const merged = [...new Set([...(l.photoIds as string[]), ...(extra ?? [])])];
    if (merged.length === 0) throw new AppError("MARKET_PHOTO_REQUIRED", "사진이 한 장 이상 있어야 올릴 수 있다");
    await this.assertOwnPhotos(l.userId, merged, 1);
    return merged;
  }

  /** "올려 줘", "걸어 둬" (errand-actions의 confirm이 부른다, 돈 없음). 두 번 눌러도 같다. */
  async open(errandId: string, photoIds?: string[]): Promise<void> {
    const errand = await this.mustErrand(errandId);
    let folded: FoldItem;
    if (errand.kind === "sell") {
      const l = await this.repo.listingByErrand(errandId);
      if (l === undefined) throw new AppError("NOT_FOUND", "매물 초안이 없다");
      folded = { itemKey: l.id, title: l.title, fold: foldListed(l.priceShown), photoIds: l.photoIds as string[] };
      if (l.status === "draft") {
        const photos = photoIds ?? (l.photoIds as string[]);
        if (photos.length === 0) throw new AppError("MARKET_PHOTO_REQUIRED", "사진이 한 장 이상 있어야 올릴 수 있다"); // 사진 없는 매물은 열리지 않는다 (DR-89)
        if (photoIds !== undefined && (await this.repo.updateListing(l.id, { photoIds }, "draft")) === undefined) return; // 그 사이 열렸거나 내렸다
        folded = { ...folded, photoIds: photos };
      }
      if (!(await this.repo.setListingStatus(l.id, ["draft"], "listed"))) return; // 이미 열렸다
    } else if (errand.kind === "buy") {
      const w = await this.repo.wantByErrand(errandId);
      if (w === undefined) throw new AppError("NOT_FOUND", "구하기 초안이 없다");
      if (!(await this.repo.setWantStatus(w.id, ["draft"], "wanting"))) return;
      folded = { itemKey: w.id, title: w.summary, fold: { status: FOLD_TEXT.wanting }, live: true };
    } else {
      throw new AppError("VALIDATION", "중고 심부름이 아니다");
    }
    await this.apply(errandId, { type: "market_opened", source: "server" });
    await this.publishFold(errand, folded); // 초안 카드가 "올렸어요 · 가격", "찾는 중" 한 줄로 접힌다 (DR-98)
    await this.jobs.enqueue(JOBS.match, "open", {});
  }

  async withdrawListing(userId: string, listingId: string): Promise<void> {
    const l = await this.repo.listing(listingId);
    if (l === undefined || l.userId !== userId) throw new AppError("NOT_FOUND", "매물이 없다");
    if (l.status === "withdrawn") return;
    // 흥정 중(matched)이면 그 거래를 접고 같이 내린다 (사용자가 빠져나갈 길, Y-41). 성사 제안 뒤의 거래는 지금처럼 내릴 수 없다
    const folded = l.status === "matched" && (await this.foldMatchedFor(await this.repo.dealBySellerErrand(l.errandId), "seller"));
    if (!folded && !(await this.repo.setListingStatus(listingId, ["draft", "listed"], "withdrawn"))) throw new AppError("MARKET_LISTING_CLOSED", "거래가 진행 중이라 내릴 수 없다");
    await this.apply(l.errandId, { type: "market_closed", source: "user" });
    await this.publishFold(await this.mustErrand(l.errandId), { itemKey: l.id, title: l.title, fold: { status: FOLD_TEXT.listingWithdrawn }, photoIds: l.photoIds as string[] }); // "내렸어요" (DR-103)
  }

  async withdrawWant(userId: string, wantId: string): Promise<void> {
    const w = await this.repo.want(wantId);
    if (w === undefined || w.userId !== userId) throw new AppError("NOT_FOUND", "구하기가 없다");
    if (w.status === "withdrawn") return;
    const folded = w.status === "matched" && (await this.foldMatchedFor(await this.repo.dealByBuyerErrand(w.errandId), "buyer"));
    if (!folded && !(await this.repo.setWantStatus(wantId, ["draft", "wanting"], "withdrawn"))) throw new AppError("MARKET_LISTING_CLOSED", "거래가 진행 중이라 내릴 수 없다");
    await this.apply(w.errandId, { type: "market_closed", source: "user" });
    await this.publishFold(await this.mustErrand(w.errandId), { itemKey: w.id, title: w.summary, fold: { status: FOLD_TEXT.wantWithdrawn } }); // "그만 찾기로 했어요" (DR-103)
  }

  /** 내리기로 흥정 중 거래를 접는다 ("이야기가 끝났어요", 상대에게는 그만둔 것으로). 그 쪽은 다시 열지 않고 바로 내린다. 접었으면 true. */
  private async foldMatchedFor(deal: DealRow | undefined, side: Side): Promise<boolean> {
    if (deal === undefined || deal.status !== "matched") return false;
    return await this.failDeal(await this.ctx(deal), ["matched"], "declined", undefined, { withdraw: side });
  }

  async patchListing(
    userId: string,
    listingId: string,
    patch: { title?: string; body?: string; priceShown?: bigint; floor?: bigint; area?: string; slots?: string[]; photoIds?: string[] },
  ): Promise<ListingView> {
    const l = await this.repo.listing(listingId);
    if (l === undefined || l.userId !== userId) throw new AppError("NOT_FOUND", "매물이 없다");
    if (l.status !== "draft" && l.status !== "listed") throw new AppError("MARKET_LISTING_CLOSED", "지금은 고칠 수 없다");
    // 열린 뒤에는 가격(공개 가격, 최저가)을 고치지 못한다: 값을 바꿔 가며 상대 한계를 떠보는 길을 막는다. 바꾸려면 내리고 새로 올린다.
    if (l.status === "listed" && (patch.priceShown !== undefined || patch.floor !== undefined)) throw new AppError("VALIDATION", "열린 매물은 가격을 고칠 수 없다. 내리고 새로 올려 달라");
    if (patch.priceShown !== undefined && (patch.priceShown <= 0n || patch.priceShown > MAX_PRICE_AOKRW)) throw new AppError("VALIDATION", "가격이 맞지 않는다");
    if (patch.floor !== undefined && patch.floor <= 0n) throw new AppError("VALIDATION", "최저가는 0보다 커야 한다");
    this.assertNoContact([patch.title, patch.body, patch.area].filter((x): x is string => x !== undefined));
    if (patch.slots !== undefined) this.assertSlots(patch.slots);
    const price = patch.priceShown ?? l.priceShown;
    const floor = patch.floor ?? this.unseal(l.floorEnc);
    if (floor > price) throw new AppError("VALIDATION", "최저가가 보여 줄 가격보다 높다");
    if (patch.photoIds !== undefined) await this.assertOwnPhotos(userId, patch.photoIds, 1);
    // 초안이면 카드가 가리키는 내용이 바뀐다: 쓰기 전에 살아 있는 올려 줘 토큰을 죽인다 (옛 카드가 사용자가 보지 못한 값으로 매물을 여는 일이 없게). 새 카드는 부른 쪽이 낸다
    if (l.status === "draft") await this.cards.expirePeerTokens(l.errandId);
    const updated = await this.repo.updateListing(listingId, {
      ...(patch.title === undefined ? {} : { title: patch.title.trim() }),
      ...(patch.body === undefined ? {} : { body: patch.body.trim() }),
      ...(patch.priceShown === undefined ? {} : { priceShown: patch.priceShown }),
      ...(patch.floor === undefined ? {} : { floorEnc: this.seal(patch.floor) }),
      ...(patch.area === undefined ? {} : { area: patch.area.trim() }),
      ...(patch.slots === undefined ? {} : { slotsJson: patch.slots }),
      ...(patch.photoIds === undefined ? {} : { photoIds: patch.photoIds }),
    }, l.status); // 읽은 뒤 상태가 바뀌었으면(열렸다, 내렸다) 0행: 쓰지 않는다
    if (updated === undefined) throw new AppError("MARKET_LISTING_CLOSED", "지금은 고칠 수 없다");
    return await this.listingView(updated, userId);
  }

  // ============================================================ 짝 찾기
  /** 제목, 분류, 조건, 동네로만 맞춘다 (가격은 보지 않는다). 먼저 건 구하기부터. 만든 거래 수를 돌려준다. */
  async runMatch(): Promise<number> {
    const wants = await this.repo.wantingWants();
    let made = 0;
    for (const want of wants) {
      const listed = await this.repo.listedListings();
      const wantTokens = new Set(tokens(want.summary));
      for (const listing of listed) {
        if (listing.userId === want.userId) continue;
        if (isDemoUserId(want.userId) && isDemoUserId(listing.userId)) continue; // 개발 데모 상대끼리는 짝이 되지 않는다 (진짜 사용자와 데모 상대만)
        if (!this.fits(want, listing, wantTokens)) continue;
        if (await this.peer.isBlocked(want.userId, listing.userId)) continue;
        // 한 번 시도한 짝(접힌 것 포함)은 다시 맞추지 않는다. 한 매물이 하루에 시도하는 거래 수도 제한한다.
        if (await this.repo.pairExists(listing.id, want.id)) continue;
        if ((await this.repo.countDealsOfListingSince(listing.id, new Date(this.clock.nowMs() - DAY_MS))) >= MAX_DEALS_PER_LISTING_PER_DAY) continue;
        if (await this.createDeal(listing, want)) {
          made += 1;
          break;
        }
      }
    }
    return made;
  }

  private fits(want: WantRow, listing: ListingRow, wantTokens: Set<string>): boolean {
    if (want.category !== "" && listing.category !== "" && want.category.toLowerCase() !== listing.category.toLowerCase()) return false;
    if (want.area !== "" && listing.area !== "") {
      const a = new Set(tokens(want.area));
      if (!tokens(listing.area).some((t) => a.has(t))) return false;
    }
    const haystack = new Set(tokens(listing.title + " " + listing.body));
    for (const t of wantTokens) if (haystack.has(t)) return true;
    return false;
  }

  private async createDeal(listing: ListingRow, want: WantRow): Promise<boolean> {
    if (!(await this.repo.setListingStatus(listing.id, ["listed"], "matched"))) return false;
    if (!(await this.repo.setWantStatus(want.id, ["wanting"], "matched"))) {
      await this.repo.setListingStatus(listing.id, ["matched"], "listed");
      return false;
    }
    const dealId = uuidv7();
    const inserted = await this.repo.insertDeal({ id: dealId, listingId: listing.id, wantId: want.id, sellerErrandId: listing.errandId, buyerErrandId: want.errandId, status: "matched", createdAt: new Date(this.clock.nowMs()) });
    if (!inserted) {
      await this.repo.setListingStatus(listing.id, ["matched"], "listed");
      await this.repo.setWantStatus(want.id, ["matched"], "wanting");
      return false;
    }
    await this.apply(listing.errandId, { type: "progressed", source: "server", substep: "matched" });
    await this.apply(want.errandId, { type: "progressed", source: "server", substep: "matched" });
    const thread = await this.peer.openThread({ template: "market", refId: dealId, errandIds: [listing.errandId, want.errandId] });
    await this.push(listing.userId, "market_match", "deal:" + dealId + ":match:seller", PUSH.match(listing.title), listing.errandId);
    await this.push(want.userId, "market_match", "deal:" + dealId + ":match:buyer", PUSH.match(listing.title), want.errandId);
    // 값은 여기서 정하지 않는다 (Y-41): 용이끼리 흥정해 한쪽이 받아들일 때 그 값으로 성사 제안이 간다 (commitHaggle -> propose).
    // 질문도 값도 서버가 짓지 않는다: 구매자 용이(agent)의 차례를 peer.turn 사건으로 연다. 사건은 거래를 다 만든 뒤 맨 끝에 낸다
    this.events.emit(EVENTS.peerTurn, { threadId: thread.id, template: "market", refId: dealId, toErrandId: want.errandId } satisfies PeerTurnEvent);
    return true;
  }

  /**
   * 용이끼리 말에 자기 쪽 한계 가격이 그대로 나오면 줄을 가린다: 판매자 쪽 말은 판매자의 최저가만, 구매자 쪽 말은 구매자의 최고가만 본다.
   * 상대 쪽 값은 보지 않는다 (가려지는지로 상대 값을 알아맞히는 길을 만들지 않는다). 한계 가격 두 값을 함께 보는 것은 흥정 검사(checkHaggle, propose)뿐이다.
   * 흥정 줄(제시, 받아들임)은 이 검사를 그대로 받지 않는다 (sayHaggle): 한계 값 그대로의 제시는 정당한 마지막 제시다 (Y-41).
   * 용이 줄은 거래가 아직 이야기 중(matched)일 때만 적힌다: 적는 문장 안에서 거래 상태를 함께 본다 (접힌 뒤, 성사 뒤의 늦은 줄이 붙지 않는다, 경합 포함).
   */
  private async sayChecked(dealId: string, side: Side, text: string, options: { turn?: boolean } = {}): Promise<{ text: string; filtered: boolean }> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    const leaks = mentionsAmount(text, this.unseal(side === "seller" ? ctx.listing.floorEnc : ctx.want.ceilingEnc));
    if (leaks) this.logger.warn("용이 말에 한계 가격이 나와 가렸다 deal=" + dealId);
    return await this.sayAsYongi(ctx, side, leaks ? MASKED_LINE : text, options, leaks);
  }

  /** 용이 줄 하나를 적는다 (막힌 이야기, 이야기 중이 아닌 거래는 같은 빈 글로 조용히 끝난다). */
  private async sayAsYongi(ctx: Ctx, side: Side, text: string, options: { turn?: boolean; meta?: LineMeta }, masked = false): Promise<{ text: string; filtered: boolean }> {
    const thread = await this.peer.threadByRef("market", ctx.deal.id);
    if (thread === undefined) throw new AppError("NOT_FOUND", "이야기가 없다");
    // 막기가 걸린 이야기는 가림 검사까지 가지 않는다: 가려졌는지 여부로도 막혔다는 신호가 새지 않게 같은 빈 글로 끝낸다 (peer.say도 같은 결과)
    if (await this.peer.isThreadBlocked(thread)) return { text: "", filtered: false };
    const said = await this.peer.say(thread.id, { errandId: side === "seller" ? ctx.seller.id : ctx.buyer.id, role: "yongi" }, text, { ...options, onlyIf: this.repo.talkOpenSql(ctx.deal.id) });
    return masked && said.text !== "" ? { text: said.text, filtered: true } : said;
  }

  /** 구매자 쪽 용이의 질문 (agent). 걸러서 적고, 판매자 쪽 차례를 연다 (`turn: false`면 열지 않는다: 차례는 흥정 차례가 끝날 때 한 번 연다). */
  async ask(dealId: string, text: string, options: { turn?: boolean } = {}): Promise<{ text: string; filtered: boolean }> {
    return await this.sayChecked(dealId, "buyer", text, options);
  }

  // ============================================================ 흥정 (Y-41)
  /**
   * 흥정 차례를 시작해도 되나 (agent의 peer.turn 처리기가 모델을 부르기 전에 본다). 되면 이 차례의 키, 아니면 undefined:
   * - 거래가 이야기 중(matched)이 아니면 (접힘, 성사 뒤 등) 차례가 없다.
   * - 이야기가 HAGGLE_MAX_LINES 줄을 넘었으면 "가격이 안 맞았어요"로 접는다 (안전망).
   * - 마지막 용이 줄이 내 줄이면 내 차례가 아니다 (상대가 아직 답하지 않았다). 아무 줄도 없으면 구매자만 시작한다.
   * 키(`turnKey`)는 이 차례가 답하는 상대 줄 id에 쪽을 붙인 값이다: 같은 차례가 두 번 돌아도 흥정 값은 한 번만 적힌다.
   * 차례는 거래 행에서 비교 후 바꾸기로 잡는다 (`turn_owner`): 한 거래에 한 번에 한 차례만 돈다 (판매자 답 전하기, 정리 작업, 늦은 사건이 겹쳐도 이야기가 갈라지지 않는다).
   * 되돌린 `token`으로 차례를 놓는다 (endHaggleTurn, haggleError). 잡은 뒤 차례가 아니면 바로 놓는다.
   */
  async beginHaggleTurn(dealId: string, side: Side): Promise<{ turnKey: string; token: string } | undefined> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "matched") return undefined;
    const thread = await this.peer.threadByRef("market", dealId);
    if (thread === undefined) return undefined;
    const now = this.clock.nowMs();
    const token = side + ":" + uuidv7();
    if (!(await this.repo.claimHaggleTurn(dealId, token, new Date(now), new Date(now - HAGGLE_TURN_STALE_MS)))) return undefined;
    let turnKey: string | undefined;
    try {
      const rows = await this.peer.lineRefs(thread.id);
      if (rows.length >= HAGGLE_MAX_LINES) {
        this.logger.warn("용이끼리 이야기가 " + HAGGLE_MAX_LINES + "줄에 닿아 접는다 deal=" + dealId);
        const ctx = await this.ctx(deal);
        await this.failDeal(ctx, ["matched"], "price", undefined, { line: await this.walkLine(ctx, side) });
        return undefined;
      }
      const mine = side === "seller" ? deal.sellerErrandId : deal.buyerErrandId;
      const last = rows.filter((r) => r.role !== "system").at(-1);
      if (last === undefined) turnKey = side === "buyer" ? side + ":start" : undefined;
      else if (last.fromErrandId !== mine) turnKey = side + ":" + last.id;
      return turnKey === undefined ? undefined : { turnKey, token };
    } finally {
      if (turnKey === undefined) await this.repo.releaseHaggleTurn(dealId, token, false);
    }
  }

  /** 흥정 차례를 놓는다 (이 차례일 때만). 말이나 값을 남기고 끝난 차례면 `ok`: 모델 오류 횟수를 0으로 되돌린다. */
  async endHaggleTurn(dealId: string, token: string, ok = false): Promise<void> {
    await this.repo.releaseHaggleTurn(dealId, token, ok);
  }

  /**
   * 모델을 부르지 못한 차례 (429 등 잠깐의 오류): 값 때문이 아니니 "가격이 안 맞았어요"로 접지 않는다. 차례를 놓고 거래는 이야기 중으로 두면
   * 흥정 정리 작업이 HAGGLE_IDLE_MS 뒤 같은 쪽 차례를 다시 연다. 잇달아 HAGGLE_MAX_ERRORS번이면 "기한이 지났어요"(expired)로 접는다 (값과 무관한 이유).
   */
  async haggleError(dealId: string, token: string): Promise<void> {
    const errors = await this.repo.failHaggleTurn(dealId, token);
    if (errors === undefined || errors < HAGGLE_MAX_ERRORS) return;
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "matched") return;
    this.logger.warn("흥정 차례가 잇달아 " + String(errors) + "번 모델 오류로 끝나 접는다 deal=" + dealId);
    await this.failDeal(await this.ctx(deal), ["matched"], "expired");
  }

  /** 막기가 걸린 흥정 중 거래를 조용히 접는다 (시스템 줄, 푸시 없이 "이야기가 끝났어요"). 어느 쪽에도 막혔다고 알리지 않는다. */
  async foldBlocked(dealId: string): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "matched") return;
    await this.failDeal(await this.ctx(deal), ["matched"], "expired", undefined, { quiet: true });
  }

  /**
   * 흥정 정리 작업 (1분마다): 흥정 중(matched) 거래가 멈춘 채 남지 않게 한다. 거래마다:
   * 1. 막기가 걸렸으면 조용히 접는다 (foldBlocked).
   * 2. 받아들임 줄이 적혔는데 아직 matched면 그 값으로 성사 제안을 다시 낸다 (propose는 matched일 때만 옮기므로 여러 번 돌아도 한 번). 그만둠 줄이면 다시 접는다.
   * 3. 짝이 된 지 HAGGLE_DEADLINE_MS가 지났거나 모델 오류가 HAGGLE_MAX_ERRORS번에 닿았으면 "기한이 지났어요"로 접는다.
   * 4. 돌고 있는 차례가 없고(또는 HAGGLE_TURN_STALE_MS보다 오래 잡혀 죽은 것으로 보이고) 마지막 차례 시작이 HAGGLE_IDLE_MS보다 오래됐으면
   *    차례인 쪽(마지막 용이 줄의 상대, 줄이 없으면 구매자)에 차례를 다시 연다. 서버가 다시 시작해 사건을 잃었을 때도 여기서 잇는다.
   */
  async runHaggleSweep(): Promise<void> {
    for (const deal of await this.repo.matchedDeals()) {
      try {
        await this.sweepHaggle(deal);
      } catch (error) {
        this.logger.warn("흥정 정리 실패 deal=" + deal.id + " " + (error instanceof Error ? error.name : "unknown"));
      }
    }
  }

  private async sweepHaggle(deal: DealRow): Promise<void> {
    if (await this.isDealBlocked(deal.id)) return await this.foldBlocked(deal.id);
    const end = await this.repo.endOffer(deal.id);
    if (end !== undefined) {
      if (end.kind === "accept" && end.price !== null) return await this.propose(deal.id, end.price);
      const ctx = await this.ctx(deal);
      return void (await this.failDeal(ctx, ["matched"], "price", undefined, { line: await this.walkLine(ctx, end.side === "seller" ? "seller" : "buyer") }));
    }
    const now = this.clock.nowMs();
    if (now >= deal.createdAt.getTime() + HAGGLE_DEADLINE_MS || deal.haggleErrors >= HAGGLE_MAX_ERRORS) {
      this.logger.warn("흥정이 기한 안에 끝나지 않아 접는다 deal=" + deal.id);
      return void (await this.failDeal(await this.ctx(deal), ["matched"], "expired"));
    }
    const started = deal.turnStartedAt?.getTime() ?? deal.createdAt.getTime();
    if (deal.turnOwner !== null && started >= now - HAGGLE_TURN_STALE_MS) return; // 차례가 돌고 있다
    if (deal.turnOwner === null && started > now - HAGGLE_IDLE_MS) return; // 방금 끝난 차례가 상대 차례를 열었을 것이다
    const thread = await this.peer.threadByRef("market", deal.id);
    if (thread === undefined) return;
    const last = (await this.peer.lineRefs(thread.id)).filter((r) => r.role !== "system").at(-1);
    const to = last === undefined || last.fromErrandId === deal.sellerErrandId ? deal.buyerErrandId : deal.sellerErrandId;
    this.logger.log("멈춘 흥정의 차례를 다시 연다 deal=" + deal.id);
    this.events.emit(EVENTS.peerTurn, { threadId: thread.id, template: "market", refId: deal.id, toErrandId: to } satisfies PeerTurnEvent);
  }

  /** 흥정 차례의 사실 (프롬프트 재료). 한계 가격은 그 쪽 것 하나뿐이다. 이 값은 프롬프트에만 쓴다: 로그, API 응답, 앱에 내지 않는다. */
  async haggleFacts(dealId: string, side: Side): Promise<HaggleFacts> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    const other: Side = side === "seller" ? "buyer" : "seller";
    const [mine, theirs] = await Promise.all([this.repo.latestOffer(dealId, side), this.repo.latestOffer(dealId, other)]);
    return {
      limitAokrw: this.unseal(side === "seller" ? ctx.listing.floorEnc : ctx.want.ceilingEnc),
      priceShownAokrw: ctx.listing.priceShown,
      ...(mine?.price == null ? {} : { mineAokrw: mine.price }),
      ...(theirs?.price == null ? {} : { theirsAokrw: theirs.price }),
    };
  }

  /**
   * 흥정 한 번이 서버 규칙 안인가 (서버가 막는다, 체인이 아님). 도구가 모델에 바로 돌려주고, 적을 때(commitHaggle) 한 번 더 본다.
   * - 판매자 제시: 최저가 이상, 공개 가격 이하. 구매자 제시: 0보다 크고 최고가 이하, 공개 가격 이하.
   * - 제시가 상대의 마지막 제시와 엇갈리면(판매자가 구매자 제시 이하로, 구매자가 판매자 제시 이상으로) 상대 제시가로 받아들인 것으로 본다 (`settlesAt`).
   * - 받아들임: 상대의 마지막 제시가 있어야 하고, 그 값이 내 한계 안이어야 한다.
   */
  async checkHaggle(dealId: string, side: Side, action: HaggleAction): Promise<HaggleCheck> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    if (ctx.deal.status !== "matched") return { ok: false, error: "DEAL_CLOSED", message: "이 이야기는 끝났다. 더 말하지 않는다" };
    if (action.kind === "walk") return { ok: true };
    const limit = this.unseal(side === "seller" ? ctx.listing.floorEnc : ctx.want.ceilingEnc);
    const shown = ctx.listing.priceShown;
    const theirs = (await this.repo.latestOffer(dealId, side === "seller" ? "buyer" : "seller"))?.price ?? undefined;
    const fits = (price: bigint): boolean => price > 0n && price <= shown && (side === "seller" ? price >= limit : price <= limit);
    if (action.kind === "accept") {
      if (theirs === undefined) return { ok: false, error: "NO_STANDING_OFFER", message: "상대가 아직 값을 부르지 않았다. 받아들일 값이 없다. peer_offer로 먼저 값을 부른다" };
      if (!fits(theirs)) return { ok: false, error: "CANNOT_ACCEPT", message: "그 값은 받아들일 수 없다. peer_offer로 다른 값을 부르거나 peer_walk_away로 그만둔다" };
      return { ok: true, settlesAt: theirs };
    }
    const price = action.priceAokrw;
    if (price <= 0n) return { ok: false, error: "BAD_PRICE", message: "값은 0원보다 커야 한다" };
    if (price > shown) return { ok: false, error: "ABOVE_PUBLIC_PRICE", message: "공개 가격보다 높게 부를 수 없다. 공개 가격 이하로 부른다" };
    if (side === "seller" && price < limit) return { ok: false, error: "BELOW_FLOOR", message: "판매자가 정한 최저가보다 낮게는 부를 수 없다. 더 높게 부르거나 peer_walk_away로 그만둔다" };
    if (side === "buyer" && price > limit) return { ok: false, error: "ABOVE_CEILING", message: "구매자가 정한 최고가보다 높게는 부를 수 없다. 더 낮게 부르거나 peer_walk_away로 그만둔다" };
    if (theirs !== undefined && (side === "seller" ? price <= theirs : price >= theirs) && fits(theirs)) return { ok: true, settlesAt: theirs };
    return { ok: true };
  }

  /**
   * 흥정 한 번을 적는다 (차례가 끝날 때 agent가 한 번 부른다). 다시 검사하고, 값을 저장하고(같은 차례 키면 한 번만), 이야기에 줄을 적는다 (차례는 열지 않는다: passTurn).
   * - 받아들임(또는 엇갈린 제시) -> 그 값으로 성사 제안 (propose: 시스템 줄 "값과 약속을 맞췄어요", 판매자 "이대로 팔래" 카드). 만날 시간이 없으면 지금처럼 시간 실패.
   * - 그만둠 -> "가격이 안 맞았어요"로 접는다.
   * 결과: `offered`, `agreed`, `walked`, `rejected`(규칙 밖이거나 거래가 끝났다), `duplicate`(이 차례가 이미 적혔다).
   */
  async commitHaggle(dealId: string, side: Side, action: HaggleAction, turnKey: string): Promise<"offered" | "agreed" | "walked" | "rejected" | "duplicate"> {
    const check = await this.checkHaggle(dealId, side, action);
    if (!check.ok) return "rejected";
    const ctx = await this.ctx(await this.mustDeal(dealId));
    const kind = action.kind === "walk" ? "walk" : check.settlesAt !== undefined ? "accept" : "offer";
    const price = kind === "walk" ? null : (check.settlesAt ?? (action as { priceAokrw: bigint }).priceAokrw);
    if (!(await this.repo.insertOffer({ id: uuidv7(), dealId, side, kind, price, turnKey, createdAt: new Date(this.clock.nowMs()) }))) return "duplicate";
    await this.sayHaggle(ctx, side, action.message, price, kind);
    if (kind === "walk") {
      await this.failDeal(ctx, ["matched"], "price", undefined, { line: await this.walkLine(ctx, side) });
      return "walked";
    }
    if (kind === "accept") {
      await this.propose(dealId, price as bigint);
      return "agreed";
    }
    return "offered";
  }

  /**
   * 흥정 줄 (DR-109): 용이의 짧은 말만 글로 적고, 제시가는 줄의 덧붙임(`meta.offer`)으로 싣는다 (앱이 말풍선 안 값 칩으로 그린다. 글 뒤 "(80,000원)" 붙이기는 없다).
   * 받아들임 말에는 칩이 없다 (받아들인 값은 시스템 줄 "{용이}가 {가격}을 받아들였어요"가 보인다). 자기 한계 가격이 말에 나오면 가리는 검사는 말 부분에만,
   * 그 값이 이 제시가와 다를 때만 건다 (한계 값 그대로 부르는 제시는 정당하다, Y-41).
   */
  private async sayHaggle(ctx: Ctx, side: Side, message: string, price: bigint | null, kind: "offer" | "accept" | "walk"): Promise<void> {
    const limit = this.unseal(side === "seller" ? ctx.listing.floorEnc : ctx.want.ceilingEnc);
    const leaks = (price === null || price !== limit) && mentionsAmount(message, limit);
    if (leaks) this.logger.warn("흥정 말에 한계 가격이 나와 말 부분을 가렸다 deal=" + ctx.deal.id);
    const said = leaks ? MASKED_LINE : message.trim();
    const meta: LineMeta | undefined = kind === "offer" && price !== null ? { offer: aokrwToString(price) } : kind === "walk" ? { mark: "walk" } : undefined;
    await this.sayAsYongi(ctx, side, said, { turn: false, ...(meta === undefined ? {} : { meta }) }, leaks);
  }

  /** "{용이}가 흥정을 그만뒀어요. 가격이 안 맞았어요" (DR-109): 그만둠, 40줄 넘김, 아무 일 없이 끝난 차례. 그 쪽 용이 이름으로 쓴다 */
  private async walkLine(ctx: Ctx, side: Side): Promise<{ text: string; mark: "walk" }> {
    const view = await this.peer.peerView(side === "seller" ? ctx.seller.userId : ctx.buyer.userId, "market");
    return { text: withParticle(view.yongiName, "이/가") + " 흥정을 그만뒀어요. 가격이 안 맞았어요", mark: "walk" };
  }

  /** 흥정 차례가 끝났다: 거래가 아직 이야기 중이면 상대 쪽 차례를 연다 (한 차례에 한 번, 차례를 놓은 뒤에 부른다). 막기가 걸렸으면 조용히 접는다. */
  async passTurn(dealId: string, from: Side): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "matched") return;
    const thread = await this.peer.threadByRef("market", dealId);
    if (thread === undefined) return;
    if (await this.peer.isThreadBlocked(thread)) return await this.foldBlocked(dealId);
    const to = from === "seller" ? deal.buyerErrandId : deal.sellerErrandId;
    this.events.emit(EVENTS.peerTurn, { threadId: thread.id, template: "market", refId: dealId, toErrandId: to } satisfies PeerTurnEvent);
  }

  /**
   * 모델이 답했는데 차례가 아무 일 없이 끝났다(말도 값도 없음): 서버가 정해진 대로 그 쪽이 그만둔 것으로 본다 ("가격이 안 맞았어요").
   * 이야기가 소리 없이 멈춰 매물과 구하기가 묶인 채 남지 않게 한다 (Y-41 "멈추지 않는다"). 모델 오류는 여기가 아니라 haggleError로 간다.
   */
  async haggleFallback(dealId: string, side: Side): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "matched") return;
    this.logger.warn("흥정 차례가 아무 일 없이 끝나 접는다 deal=" + dealId + " side=" + side);
    const ctx = await this.ctx(deal);
    await this.failDeal(ctx, ["matched"], "price", undefined, { line: await this.walkLine(ctx, side) });
  }

  /** 판매자 쪽 용이의 답 (agent 도구). 상대 한계 가격은 이 길로 지나가지 않는다. */
  async answer(dealId: string, text: string, options: { turn?: boolean } = {}): Promise<{ text: string; filtered: boolean }> {
    return await this.sayChecked(dealId, "seller", text, options);
  }

  /** 판매자 용이가 모르는 질문을 판매자에게 묻는다 (푸시). `keySuffix`는 한 거래에서 물음이 여러 번 열릴 때 푸시 중복 방지 키를 가른다. */
  async askSeller(dealId: string, question: string, keySuffix = ""): Promise<void> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    await this.push(ctx.seller.userId, "market_question", "deal:" + dealId + ":question" + keySuffix, PUSH.question(ctx.listing.title, question), ctx.seller.id);
  }

  // ---- 판매자 용이가 판매자(사람)에게 묻고 답을 이야기로 잇는 길 (peer_ask_owner, 판매자의 답은 `replyTo`)
  // 규칙: 한 거래에 열린 물음은 한 번에 하나다. 판매자가 답해 닫힌 뒤(또는 OWNER_QUESTION_TTL_MS가 지난 뒤)에는 새 물음을 다시 열 수 있다.
  /** 판매자가 이 시간 안에 답하지 않은 물음은 닫힌 것으로 본다 (모델에 알리지 않고, 새 물음을 열 수 있다). 푸시를 다시 보내지는 않는다. */
  private ownerQuestionSince(): Date {
    return new Date(this.clock.nowMs() - OWNER_QUESTION_TTL_MS);
  }

  /** 이 거래에 판매자가 아직 답하지 않은(만료 전) 물음 (없으면 undefined). 구매자 글에서 나온 글이므로 모델에는 wrapData로만 보낸다. */
  async ownerQuestionOf(dealId: string): Promise<string | undefined> {
    const deal = await this.repo.deal(dealId);
    if (deal?.ownerQuestion == null || deal.ownerQuestionAt === null || deal.ownerQuestionAt < this.ownerQuestionSince()) return undefined;
    return deal.ownerQuestion;
  }

  /**
   * 인용 카드의 물음 상태 (DR-105). `answered`는 호출한 쪽이 알려 준다 (판매자가 이 물음에 `replyTo`로 보낸 말이 대화에 있다: 어느 기기에서 답했든 같다).
   * - 답했으면 answered.
   * - 그 물음이 지금도 이 거래의 열린 물음이고(열린 때가 같다) 24시간 안이고 거래가 끝나지 않았으면 open.
   * - 그 밖(기한 지남, 거래 끝, 다른 물음으로 바뀜, 거래가 없어짐)은 closed.
   */
  async ownerQuestionStatus(questionId: string, answered: boolean): Promise<"open" | "answered" | "closed"> {
    if (answered) return "answered";
    const parsed = parseOwnerQuestionId(questionId);
    if (parsed === undefined) return "closed";
    const deal = await this.repo.deal(parsed.dealId);
    if (deal === undefined || deal.ownerQuestion === null || deal.ownerQuestionAt === null) return "closed";
    // 이야기 중(matched)이 아닌 거래(접힘, 성사 뒤)의 물음은 닫혔다: 그 뒤의 답은 이야기에 적히지 않는다
    if (deal.ownerQuestionAt.getTime() !== parsed.at || deal.ownerQuestionAt < this.ownerQuestionSince() || deal.status !== "matched") return "closed";
    return "open";
  }

  /**
   * 판매자 용이가 모르는 것을 판매자에게 묻는다: 물음을 열고(거래에 하나) 푸시를 보내고 판매자 대화에 용이 물음 말풍선을 싣는다 (그 판매 심부름에 묶는다).
   * - `asked`: 새로 열었다. 호출한 쪽이 이야기에 "확인해 볼게요" 줄을 적는다.
   * - `already_open`: 이미 열린 물음이 있다 (다시 묻지 않는다: 푸시도 말풍선도 더 만들지 않는다).
   * - `unavailable`: 물을 사람이 없거나 거래가 끝났다. 개발 데모 판매자는 사람이 없어서 답을 지어내지 않고 묻지도 않는다.
   *   물음이 거르기에 걸렸거나(연락처 등) 가격, 한계, 연락처를 묻는 글이어도 열지 않는다 (판매자 한계 가격을 구매자 쪽 말로 끌어내는 길이 되지 않게).
   * 말풍선은 고정 글과 판매자 자기 매물 제목뿐이다: 물음 글(구매자 쪽 글)은 푸시에만 있다. 말풍선은 대화 기록으로 저장되어 다음 차례의 모델 입력에 되돌아가는데,
   * 구매자 글이 거르지 않은 용이 말로 둔갑해 들어가면 안 되기 때문이다.
   */
  async askOwner(dealId: string, question: string): Promise<"asked" | "already_open" | "unavailable"> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    if (isDemoUserId(ctx.seller.userId) || ctx.deal.status !== "matched") return "unavailable";
    const oneLine = question.replace(/[\r\n\t<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    const checked = filterLine(oneLine);
    if (oneLine === "" || checked.filtered || checked.text === "" || OWNER_FORBIDDEN_TOPIC.test(oneLine)) return "unavailable";
    const clean: string = checked.text;
    const at = new Date(this.clock.nowMs());
    if (!(await this.repo.claimOwnerQuestion(dealId, clean, at, this.ownerQuestionSince()))) {
      const now = await this.repo.deal(dealId);
      return now !== undefined && now.ownerQuestion !== null && now.status === "matched" ? "already_open" : "unavailable";
    }
    await this.askSeller(dealId, clean, ":" + at.getTime());
    // 판매자 대화: 용이 말풍선(원문 없음) 다음에 인용 카드 (원문). 인용 카드는 모델 기록에 들어가지 않는다 (DR-102)
    const peer = await this.peer.peerView(ctx.buyer.userId, "market");
    this.publish(ctx.seller.userId, { type: "say", messageId: uuidv7(), text: OWNER_ASK_BUBBLE(ctx.listing.title, peer.yongiName), errandId: ctx.seller.id });
    this.publish(ctx.seller.userId, { type: "peer_question", questionId: ownerQuestionId(dealId, at.getTime()), peerName: peer.yongiName, peerSpecies: peer.species, itemTitle: ctx.listing.title, text: Array.from(clean).slice(0, PEER_QUESTION_TEXT_MAX_CHARS).join(""), status: "open" });
    return "asked";
  }

  /**
   * 판매자가 인용 카드의 답하기로 한 답을 이야기로 잇는다 (`POST /chat/messages`의 `replyTo`, DR-102): 이 사용자가 판매자인 거래이고 `questionId`의 물음이 열려 있을 때만.
   * 답은 `answer`와 같은 거르기와 한계 가격 가림을 거쳐 적히고 (적히면, 돌고 있는 흥정 차례가 없을 때 구매자 용이의 차례가 열린다), 그 물음은 닫힌다. 모델은 이 길에 없다.
   * - `already`: 이 `answerKey`(답을 보낸 말의 clientMessageId)로 이미 이 물음이 닫혔다 (같은 말의 재시도: 다시 전하지 않는다, 닫은 뒤 말을 저장하기 전에 죽었어도 재시도가 성공한다).
   * - `unknown`: questionId가 맞지 않거나 없는 거래, 남의 거래 (있는지 없는지 알리지 않으려고 NOT_FOUND로 같게).
   * - `none`: 열린 물음이 없다 (이미 답했거나 만료, 거래가 끝났다. 물음을 닫은 뒤 적기 전에 거래가 닫힌 경우도).
   * - `changed`: 물음이 그 사이 다른 것으로 바뀌었다. 아무것도 적지 않는다 (새 물음의 답이 아닐 수 있다).
   */
  async relayOwnerAnswer(userId: string, questionId: string, text: string, answerKey: string): Promise<{ status: "written"; text: string; filtered: boolean } | { status: "unknown" | "already" | "none" | "changed" }> {
    const parsed = parseOwnerQuestionId(questionId);
    if (parsed === undefined) return { status: "unknown" };
    const deal = await this.repo.deal(parsed.dealId);
    if (deal === undefined) return { status: "unknown" };
    const ctx = await this.ctx(deal);
    if (ctx.seller.userId !== userId) return { status: "unknown" };
    if (deal.ownerAnswerKey === answerKey) return { status: "already" };
    if (deal.ownerQuestion === null || deal.ownerQuestionAt === null || deal.ownerQuestionAt < this.ownerQuestionSince() || deal.status !== "matched") return { status: "none" };
    const at = deal.ownerQuestionAt;
    if (at.getTime() !== parsed.at) return { status: "changed" };
    // 먼저 닫는다: 같은 답이 두 번 가지 않게, 그 사이 열린 새 물음을 닫지 않게 (열린 때가 같을 때만 닫힌다)
    if (!(await this.repo.clearOwnerQuestion(parsed.dealId, at, answerKey))) return { status: "changed" };
    let said: { text: string; filtered: boolean };
    try {
      // 차례는 여기서 열지 않는다 (turn: false): 흥정 차례가 돌고 있으면 그 차례가 끝날 때 상대 차례를 연다. 이야기가 두 갈래로 갈라지지 않게
      said = await this.answer(parsed.dealId, text, { turn: false });
    } catch (error) {
      await this.repo.claimOwnerQuestion(parsed.dealId, deal.ownerQuestion, at, this.ownerQuestionSince()).catch(() => undefined);
      throw error;
    }
    const after = await this.repo.deal(parsed.dealId);
    // 그 사이 거래가 닫혀 적히지 않았다 (막기로 안 적힌 것은 지금처럼 written: 막혔다는 신호를 만들지 않는다)
    if (said.text === "" && after?.status !== "matched") return { status: "none" };
    // 돌고 있는 차례가 없을 때만 구매자 용이의 차례를 연다 (잡기는 비교 후 바꾸기라, 그 사이 시작된 차례와 겹쳐도 하나만 돈다)
    if (said.text !== "" && after?.status === "matched" && after.turnOwner === null) await this.passTurn(parsed.dealId, "seller");
    return { status: "written", ...said };
  }

  // ============================================================ 성사가와 카드
  /**
   * 흥정에서 합의한 값으로 성사 제안 (Y-41: 받아들인 값이 성사가). 두 한계 가격과 공개 가격 안인지 한 번 더 보고, 만날 시각을 고르고, 판매자 성사 카드를 낸다.
   * 값이 한계 밖(그 사이 매물이 바뀜 등)이면 "가격이 안 맞았어요", 시각이 없으면 "만날 시간을 못 맞췄어요"로 접는다.
   */
  private async propose(dealId: string, agreedAokrw: bigint): Promise<void> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    if (!agreedPriceFits(agreedAokrw, this.unseal(ctx.listing.floorEnc), this.unseal(ctx.want.ceilingEnc), ctx.listing.priceShown)) return void (await this.failDeal(ctx, ["matched"], "price"));
    const result = { price: agreedAokrw };
    const meetAt = this.pickSlot(ctx.listing.slotsJson as string[]);
    if (meetAt === null) return void (await this.failDeal(ctx, ["matched"], "time"));
    const shipBy = new Date(meetAt.getTime() + SHIP_GRACE_MS);
    if (shipBy.getTime() > this.clock.nowMs() + MAX_SHIP_AHEAD_MS) return void (await this.failDeal(ctx, ["matched"], "time"));
    const moved = await this.repo.transition(dealId, ["matched"], { status: "proposed", price: result.price, meetAt, place: ctx.listing.area, shipBy });
    if (moved === undefined) return;
    // 받아들임 줄 (DR-109): "{받아들인 용이}가 {가격}을 받아들였어요" (check good). 받아들임 기록이 없는 옛 길은 지금 글
    const end = await this.repo.endOffer(dealId);
    if (end !== undefined && end.kind === "accept") {
      const by = await this.peer.peerView(end.side === "seller" ? ctx.seller.userId : ctx.buyer.userId, "market");
      await this.systemLine(dealId, withParticle(by.yongiName, "이/가") + " " + withParticle(formatWon(result.price), "을/를") + " 받아들였어요", { mark: "accept", offer: aokrwToString(result.price) });
    } else await this.systemLine(dealId, PEER_SYSTEM_LINES.agreed);
    await this.apply(ctx.seller.id, { type: "card_issued", source: "server" });
    const seller = await this.mustErrand(ctx.seller.id);
    const peerSummary = await this.peerSummary(ctx.buyer.userId);
    const photos = await this.photoRefs(ctx.listing.photoIds as string[]);
    const card = await this.cards.dealSellerCard(seller, dealId, {
      listingId: ctx.listing.id,
      ...(photos[0] === undefined ? {} : { thumb: photos[0] }),
      title: ctx.listing.title,
      priceAokrw: result.price,
      place: ctx.listing.area,
      meetAtMs: meetAt.getTime(),
      peer: peerSummary,
    });
    this.publish(seller.userId, { type: "confirm_card", card });
    await this.push(seller.userId, "deal_confirm", "deal:" + dealId + ":confirm:seller", PUSH.confirmSeller(ctx.listing.title, result.price), seller.id);
    await this.jobs.enqueue(JOBS.confirmTimeout, "deal:" + dealId + ":seller", { dealId, stage: "seller" }, new Date(this.clock.nowMs() + CONFIRM_WINDOW_MS));
    await this.jobs.enqueue(JOBS.confirmSoon, "deal:" + dealId + ":soon-confirm:seller", { dealId, stage: "seller" }, new Date(this.clock.nowMs() + CONFIRM_WINDOW_MS - CONFIRM_SOON_MS));
  }

  /** 판매자가 가진 만날 시각 중 지금부터 5시간(확인 2시간 + 결제 2시간 + 건넬 말미 1시간) 뒤 이후 가장 이른 것 (ISO-8601 문자열). */
  private pickSlot(slots: readonly string[]): Date | null {
    const earliest = this.clock.nowMs() + MIN_LEAD_MS;
    const times = slots.map((s) => parseSlot(s)).filter((t): t is number => t !== null && t >= earliest).sort((a, b) => a - b);
    const first = times[0];
    return first === undefined ? null : new Date(first);
  }

  private async peerSummary(userId: string): Promise<PeerSummary> {
    const view = await this.peer.peerView(userId, "market");
    return { yongiName: view.yongiName, deals: view.reputation.deals, stars: view.reputation.stars, verified: view.reputation.verified };
  }

  /** "이대로 팔래" (errand-actions의 confirm이 부른다, 판매자 errand). 구매자 결제 카드를 낸다. */
  async agree(errandId: string): Promise<void> {
    const deal = await this.repo.dealBySellerErrand(errandId);
    if (deal === undefined) throw new AppError("NOT_FOUND", "거래가 없다");
    const moved = await this.repo.transition(deal.id, ["proposed"], { status: "seller_agreed" });
    if (moved === undefined) {
      const current = await this.repo.deal(deal.id); // 동시에 두 번 눌렀으면 먼저 이긴 쪽이 이미 옮겼다
      if (current !== undefined && ["seller_agreed", "funded", "handed", "received", "disputed", "released"].includes(current.status)) return;
      throw new AppError("MARKET_DEAL_EXPIRED", "성사 제안이 지났다");
    }
    const ctx = await this.ctx(moved);
    await this.apply(ctx.seller.id, { type: "market_agreed", source: "user" });
    // 거래 카드(구매자 결제 카드)가 이어받는다: 이야기 카드는 접힌다 (DR-95). 판매자 쪽은 "팔기로 했어요 · 언제" 한 줄이 이야기 줄을 대신한다 (DR-98)
    await this.publishTalkEnded(ctx, "agreed", { seller: foldSellerAgreed((moved.meetAt as Date).getTime()) });
    const terms = await this.termsOf(ctx);
    const quote = {
      title: ctx.listing.title,
      serviceName: "중고 거래",
      amountAokrw: aokrwToString(terms.amountAokrw),
      quoteHash: marketQuoteHash(terms),
      lines: [{ label: ctx.listing.title, qty: 1, unitAokrw: aokrwToString(terms.amountAokrw), amountAokrw: aokrwToString(terms.amountAokrw) }],
      what: "중고 거래",
      payeeLabel: "마루 에스크로",
    };
    await this.errands.replaceQuote(ctx.buyer.id, quote, terms.amountAokrw);
    await this.apply(ctx.buyer.id, { type: "card_issued", source: "server" });
    const buyer = await this.mustErrand(ctx.buyer.id);
    const photos = await this.photoRefs(ctx.listing.photoIds as string[]);
    const card = await this.cards.dealBuyerCard(buyer, {
      wantId: ctx.want.id,
      photos,
      title: ctx.listing.title,
      priceAokrw: terms.amountAokrw,
      place: ctx.listing.area,
      meetAtMs: (moved.meetAt as Date).getTime(),
      peer: await this.peerSummary(ctx.seller.userId),
    });
    this.publish(buyer.userId, { type: "confirm_card", card });
    await this.push(buyer.userId, "deal_confirm", "deal:" + deal.id + ":confirm:buyer", PUSH.confirmBuyer(), buyer.id);
    await this.jobs.enqueue(JOBS.confirmTimeout, "deal:" + deal.id + ":buyer", { dealId: deal.id, stage: "buyer" }, new Date(this.clock.nowMs() + CONFIRM_WINDOW_MS));
    await this.jobs.enqueue(JOBS.confirmSoon, "deal:" + deal.id + ":soon-confirm:buyer", { dealId: deal.id, stage: "buyer" }, new Date(this.clock.nowMs() + CONFIRM_WINDOW_MS - CONFIRM_SOON_MS));
  }

  /** "안 팔래", "안 살래" (errand-actions의 decline이 부른다). 성사 전이면 거래를 접고 양쪽을 다시 연다. */
  async decline(errandId: string): Promise<void> {
    const deal = (await this.repo.dealBySellerErrand(errandId)) ?? (await this.repo.dealByBuyerErrand(errandId));
    if (deal === undefined || !["proposed", "seller_agreed"].includes(deal.status)) {
      // 접을 거래가 없거나 이미 접혔다: 눌린 카드가 크게 남지 않게 누른 쪽 줄만 보낸다 (DR-98). 이미 진행된 거래(결제 뒤)는 줄을 바꾸지 않는다
      if (deal === undefined || deal.status === "failed") await this.publishDeclinedRow(errandId);
      return;
    }
    // 누른 쪽 줄은 "안 팔기로 했어요", "안 사기로 했어요"가 대신한다 (DR-98)
    const bySeller = deal.sellerErrandId === errandId;
    await this.failDeal(await this.ctx(deal), ["proposed", "seller_agreed"], "declined", bySeller ? { seller: { status: FOLD_TEXT.sellerDeclined } } : { buyer: { status: FOLD_TEXT.buyerDeclined } });
  }

  /** 거래 없이 "안 팔래", "안 살래"가 눌렸다 (초안 그만두기, 이미 접힌 거래): 누른 쪽 줄만 보낸다. 물건이 없으면 보낼 줄도 없다. */
  private async publishDeclinedRow(errandId: string): Promise<void> {
    const errand = await this.mustErrand(errandId);
    if (errand.kind === "sell") {
      const l = await this.repo.listingByErrand(errandId);
      if (l !== undefined) await this.publishFold(errand, { itemKey: l.id, title: l.title, fold: { status: FOLD_TEXT.sellerDeclined }, photoIds: l.photoIds as string[] });
    } else if (errand.kind === "buy") {
      const w = await this.repo.wantByErrand(errandId);
      if (w !== undefined) await this.publishFold(errand, { itemKey: w.id, title: w.summary, fold: { status: FOLD_TEXT.buyerDeclined } });
    }
  }

  /**
   * 거래를 접고(failed) 양쪽 매물, 구하기, 심부름을 다시 연다. 접었으면 true (다른 길이 먼저 상태를 바꿨으면 false).
   * - `quiet`: 시스템 줄과 푸시 없이 접는다 (막기가 걸린 거래: 막혔다는 신호를 새로 만들지 않는다). 대화 속 줄은 "이야기가 끝났어요"로 바꾼다.
   * - `withdraw`: 그 쪽은 다시 열지 않고 바로 내린다 (사용자가 매물, 구하기를 내리면서 흥정 중 거래를 접는다: 그 사이 짝 찾기가 다시 묶지 않게).
   */
  private async failDeal(
    ctx: Ctx,
    from: readonly string[],
    reason: "price" | "time" | "expired" | "declined",
    own?: Partial<Record<Side, MarketFold>>,
    opts: { quiet?: boolean; withdraw?: Side; line?: { text: string; mark?: LineMeta["mark"] }; failReason?: string } = {},
  ): Promise<boolean> {
    // 이유를 같이 적는다: 용이끼리 꼬리표가 "안 맞았어요"(price, time)와 "이야기가 끝났어요"(expired, declined)를 가른다 (DR-93).
    // 확인 기한 지남은 누가 안 눌렀는지까지 적는다 (expired_seller, expired_buyer, DR-111 끝남 탭 까닭)
    const moved = await this.repo.transition(ctx.deal.id, from, { status: "failed", failReason: opts.failReason ?? reason, turnOwner: null });
    if (moved === undefined) return false;
    await this.repo.setListingStatus(ctx.listing.id, ["matched"], opts.withdraw === "seller" ? "withdrawn" : "listed");
    await this.repo.setWantStatus(ctx.want.id, ["matched"], opts.withdraw === "buyer" ? "withdrawn" : "wanting");
    if (opts.withdraw !== "seller") await this.apply(ctx.seller.id, { type: "market_reopened", source: "server" });
    if (opts.withdraw !== "buyer") await this.apply(ctx.buyer.id, { type: "market_reopened", source: "server" });
    const kind: NotificationKind = "deal_failed";
    const copy = reason === "price" ? PUSH.failedPrice() : reason === "time" ? PUSH.failedTime() : reason === "expired" ? PUSH.failedExpired() : PUSH.failedDeclined();
    // 내리기로 접히면 상대가 보는 끝 줄 (DR-112): "판매자가 매물을 내렸어요 · 이야기가 끝났어요" (구하기 "구매자가 구하기를 그만뒀어요 · ...")
    const withdrawLine = opts.withdraw === undefined ? undefined : { text: (opts.withdraw === "seller" ? "판매자가 매물을 내렸어요" : "구매자가 구하기를 그만뒀어요") + " · 이야기가 끝났어요", mark: "ended" as const };
    const fallback = reason === "price" ? PEER_SYSTEM_LINES.priceMismatch : reason === "time" ? PEER_SYSTEM_LINES.timeMismatch : reason === "expired" ? PEER_SYSTEM_LINES.expired : null;
    const line = opts.line ?? withdrawLine ?? (fallback === null ? null : { text: fallback });
    if (line !== null && opts.quiet !== true) await this.systemLine(ctx.deal.id, line.text, line.mark === undefined ? undefined : { mark: line.mark });
    // 값이나 시간이 안 맞아 접히면 "안 맞았어요" (peerStatusOf와 같은 구분). 구매자 결제 단계에서 접히면 판매자 줄도 거래가 안 됐다고 말한다 (DR-98).
    // 내리기로 접히면 상대 줄은 "{상대}와 이야기 끝 · 매물이 내려갔어요" (DR-112). 내린 쪽 줄은 곧 "내렸어요"가 대신한다
    const foldReason = opts.withdraw === "seller" ? "listingWithdrawn" : opts.withdraw === "buyer" ? "wantWithdrawn" : ctx.deal.status === "seller_agreed" ? "mismatch" : undefined;
    await this.publishTalkEnded(ctx, reason === "price" || reason === "time" ? "mismatch" : "closed", own, foldReason);
    if (opts.quiet !== true) {
      if (opts.withdraw !== "seller") await this.push(ctx.seller.userId, kind, "deal:" + ctx.deal.id + ":failed:seller", copy, ctx.seller.id);
      if (opts.withdraw !== "buyer") await this.push(ctx.buyer.userId, kind, "deal:" + ctx.deal.id + ":failed:buyer", copy, ctx.buyer.id);
    }
    await this.jobs.enqueue(JOBS.match, "reopen", {});
    return true;
  }

  private async onConfirmTimeout(dealId: string, stage: Side): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined) return;
    const waiting = stage === "seller" ? "proposed" : "seller_agreed";
    if (deal.status !== waiting) return;
    // 확인하던 쪽 카드는 시간이 지나 "지난 확인" 한 줄이 된다 (DR-98). 이야기 끝 줄은 "확인 시간 2시간이 지나 이야기가 끝났어요 · {날짜}" (clock, DR-111)
    const line = { text: "확인 시간 2시간이 지나 이야기가 끝났어요 · " + formatKstDay(this.clock.nowMs()), mark: "expired" as const };
    await this.failDeal(await this.ctx(deal), [waiting], "expired", { [stage]: { status: FOLD_TEXT.staleConfirm } }, { line, failReason: "expired_" + stage });
  }

  /**
   * 확인 기한 30분 전 푸시 한 번 (DR-111, 2026-12-11b DECISIONS 6절): 그 쪽이 아직 안 눌렀을 때만. 알림 키가 거래와 쪽마다 하나라 두 번 돌아도 한 번 간다.
   * "확인할 차례가 30분 남았어요 / {상대}와 {가격}에 맞췄어요. 안 누르면 이야기가 끝나요"
   */
  private async onConfirmSoon(dealId: string, stage: Side): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.price === null) return;
    if (deal.status !== (stage === "seller" ? "proposed" : "seller_agreed")) return;
    const ctx = await this.ctx(deal);
    const mine = stage === "seller" ? ctx.seller : ctx.buyer;
    const other = await this.peer.peerView(stage === "seller" ? ctx.buyer.userId : ctx.seller.userId, "market");
    await this.push(mine.userId, "deal_confirm", "deal:" + dealId + ":confirm-soon:" + stage, PUSH.confirmSoon(other.yongiName, deal.price), mine.id);
  }

  private async termsOf(ctx: Ctx): Promise<MarketTerms> {
    const d = ctx.deal;
    if (d.price === null || d.shipBy === null) throw new AppError("INTERNAL", "성사되지 않은 거래다");
    const photoIds = ctx.listing.photoIds as string[];
    return {
      errandRef: errandRefToBytes32(ctx.buyer.id),
      seller: await this.users.walletOf(ctx.seller.userId),
      amountAokrw: d.price,
      shipBy: Math.floor(d.shipBy.getTime() / 1000),
      listingHash: listingHash({ title: ctx.listing.title, body: ctx.listing.body, photoIds, priceShownAokrw: ctx.listing.priceShown, area: ctx.listing.area }),
    };
  }

  // ============================================================ 체인이 원본: 맞추기, 결제 뒤 열기
  private alert(message: string): void {
    this.logger.error("운영 알림: " + message);
  }

  /** 같은 일을 주기 작업이 돌 때마다 다시 알리지 않는다 (프로세스가 사는 동안 한 번). */
  private readonly alerted = new Set<string>();
  private alertOnce(key: string, message: string): void {
    if (this.alerted.has(key)) return;
    this.alerted.add(key);
    this.alert(message);
  }

  private async escrowStatus(ctx: Ctx): Promise<number> {
    return (await this.escrowDeal(ctx)).status;
  }

  private async escrowDeal(ctx: Ctx): Promise<{ status: number; shipByMs: number }> {
    return await this.chain.escrow.deal(errandRefToBytes32(ctx.buyer.id));
  }

  /**
   * 에스크로 호출을 보낸다. 확실히 올라갔으면 sent, 알 수 없으면 unknown(같은 호출을 다시 보내지 않고 체인을 다시 읽는 reconcile을 건다),
   * 체인이 이름 있는 오류로 거절했으면 던진다. 호출은 운영자 계정 하나의 줄(EscrowOperator)로 차례대로 나간다.
   */
  private async sendCall(ctx: Ctx, call: EscrowCall): Promise<{ result: "sent"; hash: Hex } | { result: "unknown" }> {
    try {
      return { result: "sent", hash: await this.send(call) };
    } catch (error) {
      if (!(error instanceof EscrowUnknownError)) throw error;
      this.alert("에스크로 " + call.fn + " 결과를 알 수 없다 deal=" + ctx.deal.id + " (체인을 다시 읽어 맞춘다)");
      await this.jobs.enqueue(JOBS.reconcile, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(this.clock.nowMs() + 60_000));
      return { result: "unknown" };
    }
  }

  /**
   * DB를 체인에 맞춘다. 체인이 앞서 있으면(호출은 올라갔는데 DB를 못 옮김) DB가 따라가고 운영 알림을 남긴다.
   * DB가 앞서 있으면(체인에 없는 상태) 알림만 남기고 건드리지 않는다. 사용자 동작과 기한 작업은 먼저 이것을 부른다.
   */
  async align(dealId: string): Promise<DealRow> {
    const deal = await this.mustDeal(dealId);
    const db = RANK[deal.status];
    if (db === undefined) return deal;
    const ctx = await this.ctx(deal);
    const onChain = await this.escrowDeal(ctx);
    const chain = onChain.status;
    if (chain === db) {
      // 새 날 잡기(reschedule)가 체인에 올라갔는데 DB를 못 옮겼다 (결과를 몰랐던 호출): 기한이 체인이 앞서 있으면 DB가 따라간다. 약속은 기한 - 1시간이다 (기한 = 약속 + 1시간으로만 만든다)
      if (chain === 1 && deal.shipBy !== null && onChain.shipByMs > deal.shipBy.getTime()) {
        this.alert("체인의 건넬 기한이 DB보다 뒤다 (새 날 잡기가 올라갔다) deal=" + dealId + ": DB를 맞춘다");
        await this.settleRescheduled(ctx, onChain.shipByMs - SHIP_GRACE_MS, Math.floor(onChain.shipByMs / 1000));
        return await this.mustDeal(dealId);
      }
      return deal;
    }
    if (chain < db) {
      this.alert("DB가 체인보다 앞서 있다 deal=" + dealId + " db=" + deal.status + " chain=" + String(chain));
      return deal;
    }
    this.alert("체인이 DB보다 앞서 있어 DB를 맞춘다 deal=" + dealId + " db=" + deal.status + " chain=" + String(chain));
    await this.catchUp(ctx, chain);
    return await this.mustDeal(dealId);
  }

  /**
   * 체인이 환불로 앞서 있는 funded 거래의 환불 이유. 표시가 하나뿐이면 그것을 따른다. 노쇼 환불과 판매자 접기를 둘 다 시도했으면(겹침) 체인 로그(CancelledBySeller)가 가른다.
   * 접기는 48시간이 지나 우리가 접은 것이면(접기 표시가 못 만남 + 48시간 뒤) 자동 접기라 판매자에게 푸시가 간다.
   */
  private async refundReasonOf(ctx: Ctx): Promise<"noShow" | "sellerCancel" | "notMetExpired" | "other"> {
    const d = ctx.deal;
    const cancel = (): "sellerCancel" | "notMetExpired" => (d.notMetAt !== null && d.sellerCancelAt !== null && d.sellerCancelAt.getTime() >= d.notMetAt.getTime() + NOT_MET_WINDOW_MS ? "notMetExpired" : "sellerCancel");
    if (d.shipRefundAttemptedAt !== null && d.sellerCancelAt !== null) {
      const byCancel = await this.chain.escrow.cancelledBySeller(errandRefToBytes32(ctx.buyer.id));
      if (byCancel === undefined) {
        // 로그를 읽지 못했다: 정직한 판매자에게 노쇼를 남기지 않는다. 사람이 본다
        this.alert("환불 이유를 체인 로그로 가르지 못했다 deal=" + d.id + ": 노쇼로 기록하지 않고 기타로 둔다");
        return "other";
      }
      if (byCancel) return cancel();
      return d.notMetAt !== null ? "notMetExpired" : "noShow";
    }
    // 못 만났어로 기다리던 거래의 환불은 판매자 노쇼가 아니다 (48시간 뒤 노쇼 환불 길로 이어진 경우 포함)
    if (d.shipRefundAttemptedAt !== null) return d.notMetAt !== null ? "notMetExpired" : "noShow";
    return d.sellerCancelAt !== null ? cancel() : "other";
  }

  private async catchUp(ctx: Ctx, chain: number): Promise<void> {
    for (let guard = 0; guard < 8; guard += 1) {
      const deal = await this.mustDeal(ctx.deal.id);
      const rank = RANK[deal.status];
      if (rank === undefined || rank >= chain) return;
      const c: Ctx = { ...ctx, deal };
      switch (deal.status) {
        case "seller_agreed":
          await this.settleFunded(c, null);
          break;
        case "funded":
          if (chain === 6) await this.settleRefunded(c, await this.refundReasonOf(c));
          else await this.settleHanded(c);
          break;
        case "handed":
          if (chain === 4 || chain === 6) await this.settleDisputed(c, "other", "체인 기록에 맞춤", []);
          else await this.settleReceived(c, null);
          break;
        case "received":
          if (chain === 5) await this.finishReleased(c, ["received"]);
          else await this.settleDisputed(c, "other", "체인 기록에 맞춤", []);
          break;
        case "disputed":
          if (chain === 5) await this.finishReleased(c, ["disputed"]);
          else await this.settleRefunded(c, "resolved");
          break;
        default:
          return;
      }
    }
  }

  /** 구매자 결제가 판정되어 심부름이 `paid`가 되면 에스크로를 연다 (errand.changed). 접힌 거래에 들어온 결제는 환불 길로 보낸다. */
  @OnEvent(EVENTS.errandChanged)
  async onErrandChanged(event: ErrandChangedEvent): Promise<void> {
    if (event.eventType !== "paid") return;
    try {
      const deal = await this.repo.dealByBuyerErrand(event.errandId);
      if (deal === undefined) return;
      if (deal.status === "seller_agreed") {
        // 결제가 확인된 뒤에만 큰 결제 카드가 "사기로 했어요 · 언제" 줄이 된다 (DR-103). 서명 단계(consent_used)는 취소, 막힘, 다시 누름이 있어 카드를 가리지 않는다
        if (deal.meetAt !== null) {
          const ctx = await this.ctx(deal);
          await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", foldBuyerAgreed(deal.meetAt.getTime())));
        }
        await this.fund(deal.id);
      } else if (deal.status === "failed") await this.handleLatePayment(await this.ctx(deal));
    } catch (error) {
      this.alert("결제 뒤 처리 실패 errand=" + event.errandId + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  /**
   * 에스크로 열기. 체인이 이미 열렸으면 호출하지 않고 DB만 맞춘다. 건넬 기한이 너무 가까우면 열지 않고 거래를 접고 환불 길로 보낸다.
   * 열기가 실패하면 오류를 올리고 reconcile이 다시 시도한다 (닫힌 반복 없이 5분 간격).
   */
  async fund(dealId: string): Promise<void> {
    const deal = await this.align(dealId);
    if (deal.status !== "seller_agreed") return;
    const ctx = await this.ctx(deal);
    if (deal.openUnknownAt !== null) {
      // 앞서 열기 결과를 알 수 없었다: 다시 보내지 않고 체인만 읽는다 (align이 읽었다, 체인은 아직 0).
      // 건넬 기한이 가깝거나 지났으면 열 수 없다: 돈이 갇히지 않게 접고 열지 않은 돈 환불 길로 보낸다 (failPaid가 refundUnopened를 건다).
      if (deal.shipBy === null || deal.shipBy.getTime() < this.clock.nowMs() + FUND_MARGIN_MS) {
        await this.failPaid(ctx);
        return;
      }
      this.alertOnce("open-unknown:" + dealId, "에스크로 열기 결과를 알 수 없었고 체인에 아직 없다 deal=" + dealId + ": 사람이 확인한 뒤 forceOpen");
      return;
    }
    if (deal.shipBy === null || deal.shipBy.getTime() < this.clock.nowMs() + FUND_MARGIN_MS) {
      await this.failPaid(ctx);
      return;
    }
    const sent = await this.sendCall(ctx, { fn: "open", terms: await this.termsOf(ctx) });
    if (sent.result === "unknown") {
      await this.repo.setDeal(dealId, { openUnknownAt: new Date(this.clock.nowMs()) });
      return;
    }
    await this.settleFunded(ctx, sent.hash);
  }

  /** 운영자 손: 열기 결과를 알 수 없었던 거래를 체인에서 확인한 뒤(아직 없을 때만) 다시 열어 본다. */
  async forceOpen(dealId: string): Promise<void> {
    const deal = await this.align(dealId);
    if (deal.status !== "seller_agreed" || deal.openUnknownAt === null) throw new AppError("VALIDATION", "열기 결과를 알 수 없어 멈춘 거래만 다시 연다");
    await this.repo.setDeal(dealId, { openUnknownAt: null });
    await this.fund(dealId);
  }

  private async settleFunded(ctx: Ctx, txHash: Hex | null): Promise<void> {
    const moved = await this.repo.transition(ctx.deal.id, ["seller_agreed"], { status: "funded", escrowTx: txHash });
    if (moved === undefined) return;
    await this.apply(ctx.seller.id, { type: "progressed", source: "server", substep: "handoff" });
    await this.apply(ctx.buyer.id, { type: "progressed", source: "server", substep: "handoff" });
    const meetAt = (moved.meetAt as Date).getTime();
    await this.jobs.enqueue(JOBS.remind, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(Math.max(this.clock.nowMs(), meetAt - MEET_REMIND_MS)));
    await this.jobs.enqueue(JOBS.meetNow, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(Math.max(this.clock.nowMs(), meetAt)));
    await this.jobs.enqueue(JOBS.shipBy, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date((moved.shipBy as Date).getTime() + 1000));
    await this.publishFoldBoth(ctx, foldFunded(meetAt, ctx.listing.area));
    // 만나는 날 0시(KST)에 거래 날 큰 카드 (DR-103). 이미 그 날이면 바로
    await this.jobs.enqueue(JOBS.dealDay, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(Math.max(this.clock.nowMs(), kstDayStartMs(meetAt))));
    const copy = PUSH.funded(meetAt, ctx.listing.area);
    await this.push(ctx.seller.userId, "deal_funded", "deal:" + ctx.deal.id + ":funded:seller", copy, ctx.seller.id);
    await this.push(ctx.buyer.userId, "deal_funded", "deal:" + ctx.deal.id + ":funded:buyer", copy, ctx.buyer.id);
  }

  /** 결제는 됐는데 안전하게 열 수 없다(건넬 기한이 가깝거나 지났다): 거래를 접고 판매자 매물은 다시 열고, 돈은 열지 않은 결제 환불 길로. */
  private async failPaid(ctx: Ctx): Promise<void> {
    const moved = await this.repo.transition(ctx.deal.id, ["seller_agreed"], { status: "failed", failReason: "deadline" }); // 건넬 기한을 못 지켜 접힘: 값이나 조건이 안 맞은 것(time)이 아니라 "이야기가 끝났어요"(closed, DR-97)
    if (moved === undefined) return;
    this.alert("결제 뒤 건넬 기한이 가까워 열지 않고 접는다 deal=" + ctx.deal.id);
    await this.repo.setListingStatus(ctx.listing.id, ["matched"], "listed");
    await this.repo.setWantStatus(ctx.want.id, ["matched"], "withdrawn");
    await this.apply(ctx.seller.id, { type: "market_reopened", source: "server" });
    await this.publishTalkEnded(ctx, "closed"); // 결제한 구매자 카드가 크게 남지 않게 양쪽 줄을 바꾼다 (DR-98)
    await this.handleLatePayment(await this.ctx(moved));
  }

  /**
   * 접힌 거래에 결제가 들어왔다(결제는 조건 해시로 이 거래 것임을 확인). 열지 않은 돈은 결제 7일 뒤 누구나 구매자에게 돌려보낼 수 있다
   * (escrow.md refundUnopened): 그 시각에 환불 작업을 건다. 운영 알림을 남긴다.
   */
  private async handleLatePayment(ctx: Ctx): Promise<void> {
    if (ctx.deal.price === null || ctx.deal.shipBy === null) return;
    const ref = errandRefToBytes32(ctx.buyer.id);
    const payment = await this.chain.router.payment(ref);
    if (payment.status === "refunded") {
      // 돌려받았다: 더 살피지 않는다
      if (ctx.deal.latePaymentAt !== null || ctx.deal.openUnknownAt !== null) await this.repo.setDeal(ctx.deal.id, { latePaymentAt: null, openUnknownAt: null });
      return;
    }
    if (payment.status !== "paid") return;
    if (payment.quoteHash.toLowerCase() !== marketQuoteHash(await this.termsOf(ctx)).toLowerCase()) return;
    const escrowState = (await this.chain.escrow.deal(ref)).status;
    if (escrowState === 1) {
      // 접힌 거래인데 체인은 열려 있다 (열기 결과를 몰라 접었는데 올라가 있던 열기가 나중에 닿았다): 조용히 두지 않는다.
      await this.recoverFundedAfterFail(ctx);
      return;
    }
    if (escrowState !== 0) return;
    // 이 결제(같은 errandRef)로는 다른 거래를 만들 수 없다 (라우터가 같은 errandRef를 다시 받지 않는다): 구하기를 내려 다시 맞추지 않는다.
    await this.repo.setWantStatus(ctx.want.id, ["draft", "wanting", "matched"], "withdrawn");
    // 같은 구하기로 이미 새로 맞춘 거래가 있으면 접는다: 같은 구매자 심부름(같은 errandRef)은 이미 쓰였으니 그 거래는 결제될 수 없다.
    for (const other of await this.repo.openDealsOfWant(ctx.want.id, ctx.deal.id)) {
      await this.failDeal(await this.ctx(other), [other.status], "declined");
    }
    if (ctx.deal.latePaymentAt === null) {
      await this.repo.setDeal(ctx.deal.id, { latePaymentAt: new Date(this.clock.nowMs()) });
      this.alert("접힌 거래에 결제가 들어왔다 deal=" + ctx.deal.id + ": 열지 않은 돈을 결제 7일 뒤 구매자에게 돌려보낸다");
    }
    await this.jobs.enqueue(JOBS.refundUnopened, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(payment.paidAtMs + REFUND_UNOPENED_AFTER_MS + 60_000));
  }

  /**
   * DB는 `failed`인데 에스크로가 Funded다. 돈이 갇히지 않게: 기록하고 구매자에게 알리고, 건넬 기한 뒤 노쇼 환불(refundUnshipped)을 건다.
   * 돈은 원래 구매자에게만 간다 (체인이 정한다). 보내기 작업은 재시도하지 않는다. 같은 일을 reconcile이 다시 불러도 알림은 한 번이다.
   */
  private async recoverFundedAfterFail(ctx: Ctx): Promise<void> {
    if (ctx.deal.shipBy === null) return;
    if (!(await this.isCurrentDealOfBuyerErrand(ctx.deal))) return;
    if (ctx.deal.latePaymentAt === null) await this.repo.setDeal(ctx.deal.id, { latePaymentAt: new Date(this.clock.nowMs()) }); // reconcile이 환불될 때까지 계속 본다
    const key = "stuck-funded:" + ctx.deal.id;
    if (!this.alerted.has(key)) {
      this.alertOnce(key, "접힌 거래인데 체인 에스크로가 열려 있다 deal=" + ctx.deal.id + ": 건넬 기한 뒤 구매자에게 돌려보낸다");
      await this.push(ctx.buyer.userId, "deal_refunded", "deal:" + ctx.deal.id + ":stuck-funded", PUSH.refundedStuck(ctx.deal.price ?? 0n), ctx.buyer.id); // 같은 키 알림은 알림 모듈이 한 번만 보낸다
      this.publish(ctx.buyer.userId, { type: "say", messageId: uuidv7(), text: STUCK_FUNDED_LINE, errandId: ctx.buyer.id });
    }
    await this.jobs.enqueue(JOBS.shipBy, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(Math.max(this.clock.nowMs(), ctx.deal.shipBy.getTime() + 1000)));
  }

  /** 에스크로 ref는 구매자 심부름이다: 같은 심부름으로 더 새로 만든 거래가 있으면 그 거래의 에스크로라 이 접힌 거래로는 건드리지 않는다. */
  private async isCurrentDealOfBuyerErrand(deal: DealRow): Promise<boolean> {
    return (await this.repo.dealByBuyerErrand(deal.buyerErrandId))?.id === deal.id;
  }

  /** 접힌 거래의 열린 에스크로 환불: 건넬 기한이 지난 뒤에만, 구매자에게만 (refundUnshipped). */
  private async refundFailedFunded(deal: DealRow): Promise<void> {
    if (deal.shipBy === null || this.clock.nowMs() <= deal.shipBy.getTime()) return;
    if (!(await this.isCurrentDealOfBuyerErrand(deal))) return;
    const ctx = await this.ctx(deal);
    if ((await this.escrowStatus(ctx)) !== 1) return;
    const sent = await this.sendCall(ctx, { fn: "refundUnshipped", ref: errandRefToBytes32(ctx.buyer.id) });
    if (sent.result === "sent") {
      this.alert("접힌 거래의 열린 에스크로를 구매자에게 돌려보냈다 deal=" + deal.id);
      await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", foldDeal(FOLD_TEXT.refunded)));
    }
  }

  private async onRefundUnopened(dealId: string): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "failed") return;
    const ctx = await this.ctx(deal);
    const ref = errandRefToBytes32(ctx.buyer.id);
    const payment = await this.chain.router.payment(ref);
    if (payment.status !== "paid") return;
    const escrowState = (await this.chain.escrow.deal(ref)).status;
    if (escrowState === 1) {
      await this.recoverFundedAfterFail(ctx);
      return;
    }
    if (escrowState !== 0) return;
    if (this.clock.nowMs() <= payment.paidAtMs + REFUND_UNOPENED_AFTER_MS) return; // 아직 이르다: reconcile이 다시 건다
    const sent = await this.sendCall(ctx, { fn: "refundUnopened", ref });
    if (sent.result === "sent") {
      this.alert("열지 않은 돈을 구매자에게 돌려보냈다 deal=" + dealId);
      await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", foldDeal(FOLD_TEXT.refunded)));
      await this.push(ctx.buyer.userId, "deal_refunded", "deal:" + dealId + ":unopened-refunded", PUSH.refundedUnopened(deal.price ?? 0n), ctx.buyer.id);
    }
  }

  /** 주기 작업: 열린 거래를 체인에 맞추고 기한이 지난 일을 마저 한다 (실패한 자동 받음, 정산, 노쇼 환불, 못 연 에스크로). 접힌 거래의 늦은 결제도 찾는다. */
  async runReconcile(): Promise<void> {
    for (const deal of await this.repo.openDeals()) {
      try {
        await this.sweepDeal(deal.id);
      } catch (error) {
        this.alert("맞추기 실패 deal=" + deal.id + ": " + (error instanceof Error ? error.message : String(error)));
      }
    }
    // 새 늦은 결제는 접힌 지 얼마 안 된 거래에서 찾고, 이미 찾은 것(latePaymentAt)은 돌려받을 때까지 기간 제한 없이 계속 살핀다 (환불 작업을 다시 건다).
    const recent = await this.repo.failedDealsSince(new Date(this.clock.nowMs() - RECENT_FAILED_MS));
    const tracked = [...(await this.repo.latePaymentDeals()), ...(await this.repo.failedOpenUnknownDeals())]; // 열기 결과를 몰라 접은 거래는 나중에 열기가 닿았는지 계속 본다
    const seen = new Set<string>();
    for (const deal of [...recent, ...tracked]) {
      if (seen.has(deal.id)) continue;
      seen.add(deal.id);
      try {
        await this.handleLatePayment(await this.ctx(deal));
      } catch (error) {
        this.alert("늦은 결제 확인 실패 deal=" + deal.id + ": " + (error instanceof Error ? error.message : String(error)));
      }
    }
  }

  private async sweepDeal(dealId: string): Promise<void> {
    const deal = await this.align(dealId);
    const now = this.clock.nowMs();
    if (deal.status === "seller_agreed") {
      const buyer = await this.errands.find(deal.buyerErrandId);
      if (buyer !== null && buyer.status === "waiting_external") await this.fund(dealId); // 결제가 끝났는데 아직 못 열었다
    } else if (deal.status === "funded" && deal.notMetAt !== null && now < deal.notMetAt.getTime() + NOT_MET_WINDOW_MS) {
      // 새 날을 기다리는 중 (48시간 안): 새 날을 자동으로 다시 시도하지 않는다 (사람이 "다시 잡기"를 다시 눌러야 한다)
    } else if (deal.status === "funded" && deal.notMetAt !== null) {
      // 48시간이 지났다: 접는다 (작업이 못 돌았을 때의 안전망). 접기가 실패하면 알리고, 건넬 기한이 지났으면 기존 노쇼 환불 길로 이어진다 (돈이 갇히지 않게)
      let threw = false;
      try {
        await this.onNotMetExpire(dealId);
      } catch (error) {
        threw = true;
        this.alert("48시간이 지났는데 접지 못했다 deal=" + dealId + ": " + (error instanceof Error ? error.message : String(error)));
      }
      // 접기 결과를 몰랐으면(접기 표시가 남아 있고 던지지 않았다) 같은 순회에서 노쇼 환불을 보내지 않는다: 다음 점검이 체인을 다시 읽는다
      const left = await this.repo.deal(dealId);
      if ((threw || left?.sellerCancelAt === null) && left?.status === "funded" && left.shipBy !== null && now > left.shipBy.getTime()) await this.onShipBy(dealId);
    } else if (deal.status === "funded" && deal.shipBy !== null && now > deal.shipBy.getTime()) {
      await this.onShipBy(dealId);
    } else if (deal.status === "handed" && deal.handedAt !== null && now >= deal.handedAt.getTime() + AUTO_RECEIVE_MS) {
      await this.onAutoReceive(dealId);
    } else if (deal.status === "received" && deal.holdEndsAt !== null && now >= deal.holdEndsAt.getTime()) {
      await this.onRelease(dealId);
    }
  }

  // ============================================================ 건넸어, 받았어, 이의
  async handed(userId: string, dealId: string): Promise<DealView> {
    const ctx = await this.ctx(await this.align(dealId));
    if (ctx.seller.userId !== userId) throw new AppError("FORBIDDEN", "판매자만 누를 수 있다");
    if (ctx.deal.status === "handed") return await this.dealView(userId, ctx.deal);
    if (ctx.deal.status !== "funded") throw new AppError("MARKET_DEAL_EXPIRED", "지금은 건넸어를 누를 수 없다");
    const sent = await this.sendCall(ctx, { fn: "markShipped", ref: errandRefToBytes32(ctx.buyer.id) });
    if (sent.result === "sent") await this.settleHanded(ctx);
    return await this.dealView(userId, await this.mustDeal(dealId));
  }

  private async settleHanded(ctx: Ctx): Promise<void> {
    const now = this.clock.nowMs();
    const moved = await this.repo.transition(ctx.deal.id, ["funded"], { status: "handed", handedAt: new Date(now), notMetAt: null });
    if (moved === undefined) return;
    await this.publishFold(ctx.seller, this.itemOf(ctx, "seller", foldDeal(FOLD_TEXT.handedSeller)));
    await this.publishDealDay(ctx, "buyer"); // 구매자는 받았어요를 누를 차례라 큰 카드가 온다 (DR-103)
    await this.push(ctx.buyer.userId, "deal_handed", "deal:" + ctx.deal.id + ":handed", PUSH.handed(), ctx.buyer.id);
    await this.jobs.enqueue(JOBS.autoReceive, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(now + AUTO_RECEIVE_MS));
    // "못 받았어"가 먼저 와 있었으면 건넸어 직후 이의로 이어진다
    if (moved.notReceivedAt !== null) await this.openDispute({ ...ctx, deal: moved }, "other", "못 받았어요", []);
  }

  async received(userId: string, dealId: string): Promise<DealView> {
    const ctx = await this.ctx(await this.align(dealId));
    if (ctx.buyer.userId !== userId) throw new AppError("FORBIDDEN", "구매자만 누를 수 있다");
    await this.markReceived(ctx, userId);
    return await this.dealView(userId, await this.mustDeal(dealId));
  }

  private async markReceived(ctx: Ctx, actor: string | null): Promise<void> {
    if (ctx.deal.status === "received") return;
    // 판매자가 아직 건넸어를 누르지 않았다 (돈은 그대로 맡겨져 있다): 기한이 지난 것과 다른 이유 코드 (DR-106)
    if (ctx.deal.status === "funded") throw new AppError("MARKET_DEAL_NOT_HANDED", "판매자가 아직 건넸어를 누르지 않았다. 누르면 알려 준다");
    if (ctx.deal.status !== "handed") throw new AppError("MARKET_DEAL_EXPIRED", "지금은 받았어를 누를 수 없다");
    const sent = await this.sendCall(ctx, { fn: "markReceived", ref: errandRefToBytes32(ctx.buyer.id) });
    if (sent.result === "sent") await this.settleReceived(ctx, actor);
  }

  private async settleReceived(ctx: Ctx, actor: string | null): Promise<void> {
    const now = this.clock.nowMs();
    const moved = await this.repo.transition(ctx.deal.id, ["handed"], { status: "received", receivedAt: new Date(now), holdEndsAt: new Date(now + HOLD_MS) });
    if (moved === undefined) return;
    await this.apply(ctx.seller.id, { type: "progressed", source: actor === null ? "job" : "user", substep: "hold" });
    await this.apply(ctx.buyer.id, { type: "progressed", source: actor === null ? "job" : "user", substep: "hold" });
    // 사는 쪽 받았어 뒤 큰 카드가 "샀어요 · 금액" 줄로 접힌다 (DR-103). 판매자 줄은 정산 때까지 "건넸어요"
    if (ctx.deal.price !== null) await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", foldDone("buyer", ctx.deal.price)));
    await this.jobs.enqueue(JOBS.release, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(now + HOLD_MS));
  }

  /** "못 받았어": 건넸어 뒤면 바로 이의, 건넸어 전이면 표시만 해 두고 건넸어 직후 이의로 잇는다. */
  async notReceived(userId: string, dealId: string): Promise<DealView> {
    const ctx = await this.ctx(await this.align(dealId));
    if (ctx.buyer.userId !== userId) throw new AppError("FORBIDDEN", "구매자만 누를 수 있다");
    if (ctx.deal.status === "funded") {
      if (ctx.deal.notReceivedAt === null) await this.repo.setDeal(dealId, { notReceivedAt: new Date(this.clock.nowMs()) });
    } else if (ctx.deal.status === "handed") {
      await this.openDispute(ctx, "other", "못 받았어요", []);
    } else if (ctx.deal.status !== "disputed") {
      throw new AppError("MARKET_DISPUTE_CLOSED", "지금은 누를 수 없다");
    }
    return await this.dealView(userId, await this.mustDeal(dealId));
  }

  async dispute(userId: string, dealId: string, body: { reason: "not_as_described" | "broken" | "missing_parts" | "other"; note?: string; photoIds?: string[] }): Promise<DealView> {
    const ctx = await this.ctx(await this.align(dealId));
    if (ctx.buyer.userId !== userId) throw new AppError("FORBIDDEN", "구매자만 이의를 걸 수 있다");
    if (ctx.deal.status === "disputed") return await this.dealView(userId, ctx.deal);
    if (ctx.deal.status !== "handed" && ctx.deal.status !== "received") throw new AppError("MARKET_DISPUTE_CLOSED", "지금은 이의를 걸 수 없다");
    if (ctx.deal.status === "received" && ctx.deal.holdEndsAt !== null && this.clock.nowMs() >= ctx.deal.holdEndsAt.getTime()) {
      throw new AppError("MARKET_DISPUTE_CLOSED", "받은 지 3일이 지났다");
    }
    const photoIds = body.photoIds ?? [];
    if (photoIds.length > 0) await this.assertOwnPhotos(userId, photoIds, 0);
    await this.openDispute(ctx, body.reason, body.note ?? null, photoIds);
    return await this.dealView(userId, await this.mustDeal(dealId));
  }

  private async openDispute(ctx: Ctx, reason: string, note: string | null, photoIds: string[]): Promise<void> {
    const sent = await this.sendCall(ctx, { fn: "dispute", ref: errandRefToBytes32(ctx.buyer.id) });
    if (sent.result === "sent") await this.settleDisputed(ctx, reason, note, photoIds);
  }

  private async settleDisputed(ctx: Ctx, reason: string, note: string | null, photoIds: string[]): Promise<void> {
    const moved = await this.repo.transition(ctx.deal.id, ["handed", "received"], { status: "disputed" });
    if (moved === undefined) return;
    await this.repo.insertDispute({ dealId: ctx.deal.id, reason, note, photoIds });
    await this.apply(ctx.seller.id, { type: "progressed", source: "user", substep: "disputed" });
    await this.apply(ctx.buyer.id, { type: "progressed", source: "user", substep: "disputed" });
    await this.publishFoldBoth(ctx, foldDeal(FOLD_TEXT.checking));
    await this.push(ctx.seller.userId, "deal_disputed", "deal:" + ctx.deal.id + ":disputed", PUSH.disputed(), ctx.seller.id);
  }

  // ============================================================ 판매자 "못 만났어" (Y-40)
  /**
   * 판매자 "못 만났어" 시트의 두 갈래. 판매자만, funded일 때만. 돈은 구매자 쪽으로만 움직인다 (cancel은 구매자에게 전액 환불).
   * 체인 호출이 거절되면(WrongState, 운영자 키 없음 등) 거래는 그대로이고 오류를 올린다. 자동으로 다시 보내지 않고 사람이 다시 누를 때만 다시 한다.
   * 상태가 같은 선택은 멱등이다: 이미 접힌(refunded) 거래에 cancel, 이미 기다리는 중(notMetAt)인 거래에 reschedule은 지금 거래를 그대로 돌려준다.
   */
  async notMet(userId: string, dealId: string, choice: NotMetChoice, round: number): Promise<DealView> {
    const ctx = await this.ctx(await this.align(dealId));
    if (ctx.seller.userId !== userId) throw new AppError("FORBIDDEN", "판매자만 누를 수 있다");
    if (ctx.deal.status === "refunded" && ctx.deal.sellerCancelAt !== null && choice === "cancel") return await this.dealView(userId, ctx.deal); // 이미 접었다 (같은 누름이 다시 왔다)
    if (ctx.deal.status !== "funded") throw new AppError("MARKET_DEAL_EXPIRED", "지금은 못 만났어를 누를 수 없다");
    // 누른 사람이 본 새 날 횟수가 다르면 그 사이 바뀐 것이다 (같은 누름이 다시 왔거나 다른 기기에서 먼저 잡았다): 아무것도 하지 않고 지금 거래를 돌려준다
    if (choice === "reschedule" && round !== ctx.deal.rescheduleCount) return await this.dealView(userId, ctx.deal);
    // 거래 날 카드가 나타나는 때(만나는 날 0시 KST)부터만 (그 전에는 누를 카드가 없다)
    if (ctx.deal.meetAt === null || this.clock.nowMs() < kstDayStartMs(ctx.deal.meetAt.getTime())) throw new AppError("MARKET_DEAL_EXPIRED", "만나는 날이 되기 전에는 누를 수 없다");
    // 건넬 기한이 지났으면 노쇼 환불 길이다 (판매자의 늦은 못 만났어로 돈이 묶이지 않게)
    if (ctx.deal.shipBy !== null && this.clock.nowMs() > ctx.deal.shipBy.getTime()) throw new AppError("MARKET_DEAL_EXPIRED", "건넬 기한이 지나 못 만났어를 누를 수 없다");
    // 에스크로가 이 동작을 아는지 먼저 본다 (옛 컨트랙트면 호출하지 않는다)
    if (!(await this.chain.escrow.supportsNotMet())) throw new AppError("SERVICE_UNAVAILABLE", "배포된 에스크로가 아직 못 만났어를 지원하지 않는다");
    // 구매자가 이미 "못 받았어"를 눌렀는데 판매자는 못 만났다고 한다: 서로 다른 말이라 운영 알림으로 남긴다 (돈은 구매자 쪽으로만 가므로 처리는 그대로)
    if (ctx.deal.notReceivedAt !== null) this.alertOnce("conflict:" + dealId, "구매자는 못 받았다고 했고 판매자는 못 만났다고 한다(" + choice + ") deal=" + dealId);
    if (choice === "cancel") await this.cancelBySeller(ctx, "seller");
    else await this.startReschedule(ctx);
    return await this.dealView(userId, await this.mustDeal(dealId));
  }

  /** 거래 접기: 서버가 운영자 키로 cancelBySeller (컨트랙트가 구매자에게만 보낸다). `expired`는 48시간이 지나 우리가 접는 것. */
  private async cancelBySeller(ctx: Ctx, by: "seller" | "expired"): Promise<void> {
    if (ctx.deal.status === "refunded" && ctx.deal.sellerCancelAt !== null) return; // 이미 접었다 (같은 누름이 다시 왔다)
    if (ctx.deal.status !== "funded") throw new AppError("MARKET_DEAL_EXPIRED", "지금은 거래를 접을 수 없다");
    // 보내기 전에 표시한다: 보낸 뒤 DB가 실패하거나 결과를 몰라도 체인 환불이 오면 판매자가 접은 환불로 맞춘다. 체인이 거절하면 지운다
    if (ctx.deal.sellerCancelAt === null) await this.repo.setDeal(ctx.deal.id, { sellerCancelAt: new Date(this.clock.nowMs()) });
    let sent;
    try {
      sent = await this.sendCall(ctx, { fn: "cancelBySeller", ref: errandRefToBytes32(ctx.buyer.id) });
    } catch (error) {
      // 체인이 거절했다. 동시에 다른 길(다른 접기, 노쇼 환불)이 먼저 환불했을 수 있다: 체인을 읽어 맞추고, 이미 환불됐으면 성공이다. 아직 funded일 때만 표시를 지운다
      const after = await this.align(ctx.deal.id);
      if (after.status === "refunded") return;
      await this.repo.clearSellerCancelIfFunded(ctx.deal.id);
      throw error;
    }
    if (sent.result === "sent") await this.settleRefunded(ctx, by === "seller" ? "sellerCancel" : "notMetExpired");
  }

  /**
   * 다시 잡기: 용이끼리 새 날을 맞춘다 (판매자의 매물 시간 중 지금부터 2시간 뒤 이후, 옛 약속보다 뒤의 가장 이른 것, propose와 같은 규칙). 돈은 에스크로에 그대로다.
   * 새 날이 있으면 바로 체인 reschedule(건넬 기한 = 새 약속 + 1시간)과 DB를 옮긴다. 없으면 48시간 시계를 걸고 기다린다: 그 안에 안 잡히면 notMetExpire가 접고 환불한다.
   */
  private async startReschedule(ctx: Ctx): Promise<void> {
    const deal = ctx.deal;
    if (deal.status !== "funded") throw new AppError("MARKET_DEAL_EXPIRED", "지금은 다시 잡을 수 없다");
    const now = this.clock.nowMs();
    if (deal.notMetAt === null && deal.rescheduleCount >= MAX_RESCHEDULES) throw new AppError("MARKET_RESCHEDULE_LIMIT", "새 날은 거래마다 두 번까지 잡을 수 있다. 거래를 접을 수는 있다");
    const next = this.pickNewSlot(ctx);
    if (next !== null) {
      // 체인이 먼저다: 거절되면 DB도 대화도 그대로이고 오류가 간다
      await this.rescheduleTo(ctx, next);
      return;
    }
    if (deal.notMetAt !== null) return; // 이미 기다리는 중이고 아직 새 날이 없다
    const marked = await this.repo.markNotMet(deal.id, new Date(now));
    if (marked === undefined) return;
    // 48시간 작업을 표시 바로 뒤에 건다: 뒤의 줄, 말, 푸시(이름 읽기)가 실패해도 돈이 묶인 채 남지 않게
    await this.jobs.enqueue(JOBS.notMetExpire, "deal:" + deal.id + ":notmet:" + String(now), { dealId: deal.id }, new Date(now + NOT_MET_WINDOW_MS));
    const names = await this.publishNotMetTalk(ctx);
    await this.sayNewDate(ctx);
    await this.push(ctx.buyer.userId, "deal_meet_soon", "deal:" + deal.id + ":notmet:" + String(deal.rescheduleCount), PUSH.notMet(names.seller, names.buyer, deal.price ?? 0n), ctx.buyer.id);
  }

  /** 판매자 대화의 용이 말 "{상대}와 새 날을 맞춰 볼게용." (DevAnswers1210). */
  private async sayNewDate(ctx: Ctx): Promise<void> {
    const peerName = (await this.peer.peerView(ctx.buyer.userId, "market")).yongiName;
    this.publish(ctx.seller.userId, { type: "say", messageId: uuidv7(), text: withParticle(peerName, "과/와") + " 새 날을 맞춰 볼게용.", errandId: ctx.seller.id });
  }

  /** 양쪽 대화에 "새 날 맞추는 중 · {상대}" 줄 (DR-108, 같은 물건의 옛 줄 자리에 선다). */
  /** 읽은 두 용이 이름을 돌려준다 (구매자 푸시가 다시 읽지 않게): seller = 판매자 용이, buyer = 구매자 용이. */
  private async publishNotMetTalk(ctx: Ctx): Promise<{ seller: string; buyer: string }> {
    const names = { seller: (await this.peer.peerView(ctx.seller.userId, "market")).yongiName, buyer: (await this.peer.peerView(ctx.buyer.userId, "market")).yongiName };
    await this.publishFold(ctx.seller, this.itemOf(ctx, "seller", foldNewDate(names.buyer), true));
    await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", foldNewDate(names.seller), true));
    return names;
  }

  /** 새 약속 후보: 판매자의 매물 시간 중 지금부터 2시간 뒤 이후이고 옛 약속과 지금 기한보다 뒤인 가장 이른 것. 건넬 기한(+1시간)은 지금부터 30일 안이어야 한다. 없으면 null. */
  private pickNewSlot(ctx: Ctx): number | null {
    const now = this.clock.nowMs();
    const after = Math.max(now + RESCHEDULE_MIN_LEAD_MS, ctx.deal.meetAt?.getTime() ?? 0);
    const times = (ctx.listing.slotsJson as string[])
      .map((slot) => parseSlot(slot))
      .filter((t): t is number => t !== null && t > after && t + SHIP_GRACE_MS <= now + RESCHEDULE_MAX_AHEAD_MS && (ctx.deal.shipBy === null || t + SHIP_GRACE_MS > ctx.deal.shipBy.getTime()))
      .sort((a, b) => a - b);
    return times[0] ?? null;
  }

  /** 새 날로 옮긴다: 체인 reschedule(이미 그 기한이면 보내지 않는다) 다음 DB. 결과를 모르면 오류로 알리고 사람이 다시 누르게 한다 (같은 날이 다시 골라지면 체인 기한을 읽어 중복으로 보내지 않는다). */
  private async rescheduleTo(ctx: Ctx, meetAtMs: number): Promise<void> {
    const newShipBy = Math.floor((meetAtMs + SHIP_GRACE_MS) / 1000);
    const onChain = await this.escrowDeal(ctx);
    if (onChain.status !== 1) {
      await this.align(ctx.deal.id); // 체인이 앞서 있으면 DB를 맞춘다
      throw new AppError("MARKET_DEAL_EXPIRED", "거래 상태가 바뀌어 다시 잡을 수 없다");
    }
    if (onChain.shipByMs < newShipBy * 1000) {
      const sent = await this.sendCall(ctx, { fn: "reschedule", ref: errandRefToBytes32(ctx.buyer.id), newShipBy });
      if (sent.result === "unknown") throw new AppError("INTERNAL", "새 날을 잡았는지 아직 알 수 없다. 잠시 뒤 다시 눌러 달라");
    }
    await this.settleRescheduled(ctx, meetAtMs, newShipBy);
  }

  /** DB에 새 날을 적고 약속 알림과 기한 작업을 새 약속으로 다시 건다 (키에 횟수를 붙여 옛 작업과 겹치지 않게). 줄을 새 날로 바꾸고 구매자에게 알린다. */
  private async settleRescheduled(ctx: Ctx, meetAtMs: number, newShipBySec: number): Promise<void> {
    const now = this.clock.nowMs();
    const wasWaiting = ctx.deal.notMetAt !== null;
    const moved = await this.repo.applyReschedule(ctx.deal.id, ctx.deal.rescheduleCount, { meetAt: new Date(meetAtMs), shipBy: new Date(newShipBySec * 1000) });
    if (moved === undefined) return;
    const round = moved.rescheduleCount;
    const key = "deal:" + ctx.deal.id + roundTail(round);
    const payload = { dealId: ctx.deal.id, round };
    await this.jobs.enqueue(JOBS.remind, key, payload, new Date(Math.max(now, meetAtMs - MEET_REMIND_MS)));
    await this.jobs.enqueue(JOBS.meetNow, key, payload, new Date(Math.max(now, meetAtMs)));
    await this.jobs.enqueue(JOBS.shipBy, key, { dealId: ctx.deal.id }, new Date(newShipBySec * 1000 + 1000));
    await this.jobs.enqueue(JOBS.dealDay, key, payload, new Date(Math.max(now, kstDayStartMs(meetAtMs))));
    const next: Ctx = { ...ctx, deal: moved };
    if (!wasWaiting) {
      // 바로 새 날이 잡혔다: 용이 말은 기다리는 경우와 같다 (대화에 먼저 말하고 줄이 새 날로 바뀐다)
      await this.sayNewDate(ctx);
    }
    await this.publishFoldBoth(next, foldFunded(meetAtMs, ctx.listing.area));
    // 새 날 잡힘 푸시는 양쪽 (DR-108). 곳은 거래 날 카드와 같은 값 (거래의 곳, 없으면 매물 동네)
    const rescheduled = PUSH.rescheduled(meetAtMs, ctx.deal.place ?? ctx.listing.area);
    await this.push(ctx.buyer.userId, "deal_meet_soon", "deal:" + ctx.deal.id + ":rescheduled" + roundTail(round), rescheduled, ctx.buyer.id);
    await this.push(ctx.seller.userId, "deal_meet_soon", "deal:" + ctx.deal.id + ":rescheduled:seller" + roundTail(round), rescheduled, ctx.seller.id);
  }

  /** 새 날을 기다린 지 48시간: 아직 funded이고 기다리는 중이면 접고 구매자에게 환불한다 (cancelBySeller). 작업이 일찍 돌았으면(옛 누름의 작업) 건너뛴다. */
  private async onNotMetExpire(dealId: string): Promise<void> {
    const deal = await this.align(dealId);
    if (deal.status !== "funded" || deal.notMetAt === null || this.clock.nowMs() < deal.notMetAt.getTime() + NOT_MET_WINDOW_MS) return;
    await this.cancelBySeller(await this.ctx(deal), "expired");
  }

  async rate(userId: string, dealId: string, stars: number): Promise<void> {
    const ctx = await this.ctx(await this.mustDeal(dealId));
    if (ctx.deal.status !== "released") throw new AppError("VALIDATION", "정산이 끝난 거래만 별점을 줄 수 있다");
    const toUserId = ctx.seller.userId === userId ? ctx.buyer.userId : ctx.buyer.userId === userId ? ctx.seller.userId : null;
    if (toUserId === null) throw new AppError("NOT_FOUND", "거래가 없다");
    await this.repo.insertRating({ dealId, fromUserId: userId, toUserId, stars });
    // 별점은 서버가 기억한다 (DR-103): 매기면 정산 끝 카드가 바로 "팔았어요 · 금액" 한 줄로 접힌다 (줄 끝 "별점 남기기"도 없어진다).
    // 이미 매긴 거래를 다시 눌러도 같은 줄을 다시 보낸다 (같은 줄이라 앱이 하나로 그린다): 카드가 크게 남은 채 굳지 않게 한다
    if (ctx.deal.price !== null) {
      const side: Side = ctx.seller.userId === userId ? "seller" : "buyer";
      await this.publishFold(side === "seller" ? ctx.seller : ctx.buyer, this.itemOf(ctx, side, foldDone(side, ctx.deal.price)));
    }
  }

  // ============================================================ 기한 작업
  /**
   * 거래 날 큰 카드 (DR-103): 만나는 날 0시(KST)부터 판매자에게 "건넸어", 사는 쪽에게 "판매자가 건넸어요" 기다림 줄.
   * 건넨 뒤(handed)에는 사는 쪽 큰 카드를 건넸어 순간에 이미 보냈다. 그 밖의 상태(환불, 이의, 정산)는 보내지 않는다. 같은 작업이 다시 돌아도 같은 카드라 앱이 하나로 그린다.
   */
  private async onDealDay(dealId: string, round = 0): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "funded") return;
    // 옛 약속의 작업이거나, 판매자가 못 만났다며 새 날을 기다리는 중이면 큰 카드를 다시 띄우지 않는다 (Y-40)
    if (round !== deal.rescheduleCount || deal.notMetAt !== null) return;
    const ctx = await this.ctx(deal);
    await this.publishDealDay(ctx, "seller");
    await this.publishDealDay(ctx, "buyer");
  }

  /**
   * 보내기 직전에 거래를 다시 읽고 그 순간의 상태로 카드를 고른다 (그 사이 건넸어가 눌렸을 수 있다): funded면 판매자 "건넸어" 카드, 사는 쪽 카드(받았어, 못 받았어).
   * handed면 사는 쪽 카드(건넨 줄 포함)만, 판매자 카드는 없다. 그 밖의 상태에서는 아무것도 보내지 않는다 (옛 카드가 새 줄을 덮지 않게).
   */
  private async publishDealDay(base: Ctx, side: Side): Promise<void> {
    try {
      const deal = await this.repo.deal(base.deal.id);
      if (deal === undefined || deal.meetAt === null || deal.price === null) return;
      const handed = deal.status === "handed";
      if (deal.status !== "funded" && !handed) return;
      if (handed && side === "seller") return;
      const ctx = { ...base, deal };
      const errand = await this.mustErrand(side === "seller" ? ctx.seller.id : ctx.buyer.id);
      const thumb = (await this.photoRefs((ctx.listing.photoIds as string[]).slice(0, 1)))[0];
      const peerName = side === "buyer" && !handed ? (await this.peer.peerView(ctx.seller.userId, "market")).yongiName : undefined;
      // 판매자 "못 만났어" 글자 버튼 (Y-40, DR-107): 배포된 에스크로가 다시 잡기와 거래 접기를 알 때만. 읽지 못하면 싣는다 (누르면 서버 not-met이 다시 보고 막는다)
      const notMet = side === "seller" ? await this.chain.escrow.supportsNotMet().catch(() => true) : false;
      const live = this.cards.dealDayLive(errand, {
        side,
        itemKey: side === "seller" ? ctx.listing.id : ctx.want.id,
        dealId: ctx.deal.id,
        title: ctx.listing.title,
        priceAokrw: deal.price,
        place: deal.place ?? ctx.listing.area,
        meetAtMs: deal.meetAt.getTime(),
        nowMs: this.clock.nowMs(),
        ...(handed ? { handed } : {}),
        ...(notMet ? { notMet } : {}),
        ...(peerName === undefined ? {} : { peerName }),
        ...(thumb === undefined ? {} : { thumb }),
      });
      this.publish(errand.userId, { type: "live_card", live });
    } catch (error) {
      this.logger.warn("거래 날 카드 실패 deal=" + base.deal.id + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  /** 정산 3일 뒤: 별점을 아직 안 준 쪽의 줄 끝에 " · 별점 남기기"를 붙인다 (DR-103). 이미 줬으면 줄을 건드리지 않는다. */
  private async onRateNudge(dealId: string): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || deal.status !== "released" || deal.price === null) return;
    const ctx = await this.ctx(deal);
    for (const side of ["seller", "buyer"] as const) {
      const errand = side === "seller" ? ctx.seller : ctx.buyer;
      if ((await this.repo.ratingFrom(dealId, errand.userId)) !== undefined) continue;
      await this.publishFold(errand, this.itemOf(ctx, side, foldDone(side, deal.price, { unrated: true })));
    }
  }

  private async onRemind(dealId: string, round = 0): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || (deal.status !== "funded" && deal.status !== "handed") || round !== deal.rescheduleCount) return;
    const ctx = await this.ctx(deal);
    const tail = roundTail(round); // 새 날마다 알림 키가 달라야 한 번씩 간다
    await this.push(ctx.seller.userId, "deal_meet_soon", "deal:" + dealId + ":soon:seller" + tail, PUSH.meetSoon(ctx.listing.title, ctx.listing.area), ctx.seller.id);
    await this.push(ctx.buyer.userId, "deal_meet_soon", "deal:" + dealId + ":soon:buyer" + tail, PUSH.meetSoon(ctx.listing.title, ctx.listing.area), ctx.buyer.id);
  }

  /** 약속 시각: 건넸어와 받았어를 누르라고 양쪽에 알린다 (건넬 기한은 약속 + 1시간). */
  private async onMeetNow(dealId: string, round = 0): Promise<void> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined || (deal.status !== "funded" && deal.status !== "handed") || round !== deal.rescheduleCount) return;
    const ctx = await this.ctx(deal);
    const tail = roundTail(round);
    await this.push(ctx.seller.userId, "deal_meet_soon", "deal:" + dealId + ":now:seller" + tail, PUSH.meetNow(), ctx.seller.id);
    await this.push(ctx.buyer.userId, "deal_meet_soon", "deal:" + dealId + ":now:buyer" + tail, PUSH.meetNow(), ctx.buyer.id);
  }

  /** 건넬 기한(약속 + 1시간)이 지났는데 건넸어가 없다: 누구나 부르는 환불 → 구매자에게 돌아가고 판매자는 노쇼. 구매자 구하기는 다시 열지 않는다. */
  private async onShipBy(dealId: string): Promise<void> {
    const failed = await this.repo.deal(dealId);
    if (failed?.status === "failed") return await this.refundFailedFunded(failed); // 접혔는데 체인에서는 열린 거래
    const deal = await this.align(dealId);
    if (deal.status !== "funded" || deal.shipBy === null || this.clock.nowMs() <= deal.shipBy.getTime()) return;
    // 판매자가 못 만났다고 했다 (Y-40): 48시간 동안은 노쇼가 아니다. 새 날이 잡히면 기한이 미뤄지고, 안 잡히면 notMetExpire가 접는다.
    // 48시간이 지났는데도 접기가 안 됐으면(접기 호출이 계속 실패한다 등) 돈이 에스크로에 갇히지 않게 기존 노쇼 환불 길로 이어진다
    if (deal.notMetAt !== null && this.clock.nowMs() < deal.notMetAt.getTime() + NOT_MET_WINDOW_MS) return;
    const ctx = await this.ctx(deal);
    // 우리가 노쇼 환불을 보낸다는 표시: 이 표시 없이 체인 환불이 오면(합의 환불 등) 노쇼가 아니다
    if (deal.shipRefundAttemptedAt === null) await this.repo.setDeal(dealId, { shipRefundAttemptedAt: new Date(this.clock.nowMs()) });
    let sent;
    try {
      sent = await this.sendCall(ctx, { fn: "refundUnshipped", ref: errandRefToBytes32(ctx.buyer.id) });
    } catch (error) {
      // 체인이 거절했다(되돌려짐): 노쇼 환불은 일어나지 않았으니 표시를 지운다
      await this.repo.setDeal(dealId, { shipRefundAttemptedAt: null });
      throw error;
    }
    // 못 만났어로 기다리다 48시간 뒤 이어진 환불은 노쇼가 아니다 (판매자에게 공개 노쇼를 남기지 않고, 접었다는 푸시가 간다)
    if (sent.result === "sent") await this.settleRefunded(ctx, deal.notMetAt !== null ? "notMetExpired" : "noShow");
  }

  private async settleRefunded(ctx: Ctx, why: "noShow" | "resolved" | "other" | "sellerCancel" | "notMetExpired"): Promise<void> {
    const noShow = why === "noShow";
    const moved = await this.repo.transition(ctx.deal.id, ["funded", "disputed"], { status: "refunded", noShow });
    if (moved === undefined) return;
    await this.repo.setListingStatus(ctx.listing.id, ["matched"], "withdrawn");
    // 구매자 구하기는 다시 열지 않는다 (구매자 심부름은 환불 확정 뒤 cancelled, market.md). 환불 확정은 인덱서가 체인 로그로 판정한다.
    await this.repo.setWantStatus(ctx.want.id, ["matched"], "withdrawn");
    await this.apply(ctx.seller.id, { type: "market_closed", source: "job" });
    const byNotMet = why === "sellerCancel" || why === "notMetExpired";
    const amount = ctx.deal.price ?? 0n;
    if (byNotMet) {
      // DR-108: 판매자 줄 "거래를 접었어요 · 돌려줬어요", 구매자 줄 "환불됐어요 · {금액}" (거래 접기, 48시간 지나 접기 둘 다)
      await this.publishFold(ctx.seller, this.itemOf(ctx, "seller", foldDeal(FOLD_TEXT.cancelledBySeller)));
      await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", foldRefundedAmount(amount)));
    } else await this.publishFoldBoth(ctx, foldDeal(FOLD_TEXT.refunded));
    const buyerPush = why === "noShow" ? PUSH.refundedNoShow(amount) : why === "sellerCancel" ? PUSH.refundedSellerCancel(amount) : why === "notMetExpired" ? PUSH.notMetExpiredBuyer(amount) : PUSH.refundedResolved(amount);
    await this.push(ctx.buyer.userId, "deal_refunded", "deal:" + ctx.deal.id + ":refunded", buyerPush, ctx.buyer.id);
    if (why === "notMetExpired") {
      // 환불은 이미 끝났다: 상대 이름을 못 읽어도 이 길이 오류로 끝나지 않게 판매자 푸시만 건너뛴다
      const buyerYongi = await this.peer.peerView(ctx.buyer.userId, "market").then((view) => view.yongiName, () => undefined);
      if (buyerYongi !== undefined) await this.push(ctx.seller.userId, "deal_refunded", "deal:" + ctx.deal.id + ":refunded:seller", PUSH.notMetExpiredSeller(buyerYongi, amount), ctx.seller.id);
      else this.logger.warn("48시간 접기 판매자 푸시를 건너뛴다 (상대 이름을 못 읽었다) deal=" + ctx.deal.id);
    }
  }

  private async onAutoReceive(dealId: string): Promise<void> {
    const deal = await this.align(dealId);
    if (deal.status !== "handed") return;
    await this.markReceived(await this.ctx(deal), null);
  }

  private async onRelease(dealId: string): Promise<void> {
    const deal = await this.align(dealId);
    if (deal.status !== "received" || deal.holdEndsAt === null || this.clock.nowMs() < deal.holdEndsAt.getTime()) return;
    const ctx = await this.ctx(deal);
    const sent = await this.sendCall(ctx, { fn: "release", ref: errandRefToBytes32(ctx.buyer.id) });
    if (sent.result === "sent") await this.finishReleased(ctx, ["received"], sent.hash);
  }

  private async finishReleased(ctx: Ctx, from: readonly string[], txHash?: Hex): Promise<void> {
    const moved = await this.repo.transition(ctx.deal.id, from, { status: "released" });
    if (moved === undefined) return;
    await this.repo.setListingStatus(ctx.listing.id, ["matched"], "sold");
    await this.repo.setWantStatus(ctx.want.id, ["matched"], "bought");
    await this.apply(ctx.seller.id, { type: "external_done", source: "job" });
    await this.apply(ctx.buyer.id, { type: "external_done", source: "job" });
    // 정산 알림은 판매자에게만 간다 (DR-44 표). 구매자는 정산 끝 카드로 안다.
    await this.push(ctx.seller.userId, "deal_released", "deal:" + ctx.deal.id + ":released:seller", PUSH.released(ctx.deal.price ?? 0n), ctx.seller.id);
    await this.publishDone(ctx, txHash);
    await this.jobs.enqueue(JOBS.rateNudge, "deal:" + ctx.deal.id, { dealId: ctx.deal.id }, new Date(this.clock.nowMs() + RATE_NUDGE_MS));
  }

  /** 정산 끝 카드를 양쪽 대화에 낸다 (별점 물음과 dealId 포함). 카드를 못 만들어도 정산은 끝난 것이다. */
  private async publishDone(ctx: Ctx, txHash: Hex | undefined): Promise<void> {
    try {
      const price = ctx.deal.price;
      if (price === null) return;
      const receiptUrl = txHash === undefined ? undefined : explorer.tx(txHash);
      for (const [side, errand, other] of [["seller", ctx.seller, ctx.buyer], ["buyer", ctx.buyer, ctx.seller]] as const) {
        const peer = await this.peer.peerView(other.userId, "market");
        const myRating = await this.repo.ratingFrom(ctx.deal.id, errand.userId);
        const card = this.cards.dealDoneCard(await this.mustErrand(errand.id), { itemKey: side === "seller" ? ctx.listing.id : ctx.want.id, side, dealId: ctx.deal.id, title: ctx.listing.title, priceAokrw: price, peerName: peer.yongiName, ...(receiptUrl === undefined ? {} : { receiptUrl }), ...(myRating === undefined ? {} : { myRating }) });
        this.publish(errand.userId, { type: "confirm_card", card });
      }
    } catch (error) {
      this.logger.warn("정산 끝 카드 실패 deal=" + ctx.deal.id + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  /** 운영자 판정 (admin 경로). 방향만 고른다: 판매자에게 정산 또는 구매자에게 환불. 금액 나누기 없음. */
  async resolve(dealId: string, toSeller: boolean, resolvedBy: string): Promise<void> {
    const ctx = await this.ctx(await this.align(dealId));
    if (ctx.deal.status !== "disputed") throw new AppError("VALIDATION", "이의가 걸린 거래만 판정한다");
    // 누가 어느 쪽으로 판정했는지는 보내기 전에 남긴다: 보낸 뒤 DB가 실패해도, 결과를 알 수 없어도 기록은 있다 (체인이 확정되면 reconcile이 상태를 맞춘다).
    // 앞서 판정이 기록됐는데 결과를 알 수 없었다면 그 호출이 먼저 닿을 수 있다: 반대 방향으로 덮어쓰지 않는다 (같은 방향은 다시 보낼 수 있다).
    // 기록은 조건부 한 문장이라 동시에 반대로 판정해도 하나만 통과한다.
    const recorded = await this.repo.resolveDispute(dealId, toSeller ? "seller" : "buyer", resolvedBy);
    if (recorded === undefined && (await this.repo.dispute(dealId)) === undefined) throw new AppError("NOT_FOUND", "이의 기록이 없는 거래다");
    if (recorded === undefined) throw new AppError("VALIDATION", "이미 반대 방향으로 판정을 보낸 거래라 바꿀 수 없다. 체인에서 결과를 확인한 뒤 맞춘다");
    let sent;
    try {
      sent = await this.sendCall(ctx, { fn: "resolve", ref: errandRefToBytes32(ctx.buyer.id), toSeller });
    } catch (error) {
      // 체인이 거절했다: 이 호출이 새로 남긴 기록만 지운다 (앞선 호출의 기록은 그 호출 결과가 맞춘다)
      if (recorded.created && recorded.at !== null) await this.repo.clearResolution(dealId, recorded.at);
      throw error;
    }
    if (sent.result === "unknown") throw new AppError("INTERNAL", "판정 결과를 아직 알 수 없다. 잠시 뒤 거래를 다시 확인해 달라");
    if (toSeller) await this.finishReleased(ctx, ["disputed"]);
    else await this.settleRefunded(ctx, "resolved");
  }

  // ============================================================ 안쪽
  /** 에스크로 호출의 유일한 길. 운영자 키가 없거나 체인이 거절하면 AppError. */
  private async send(call: EscrowCall): Promise<Hex> {
    return await this.escrow.send(call);
  }

  /** 거래의 두 사용자 (peer의 막기가 이미 열린 이야기에도 먹게). 거래나 심부름이 없으면 undefined. */
  private async participantsOf(dealId: string): Promise<readonly [string, string] | undefined> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined) return undefined;
    const [seller, buyer] = await Promise.all([this.errands.find(deal.sellerErrandId), this.errands.find(deal.buyerErrandId)]);
    return seller === null || buyer === null ? undefined : [seller.userId, buyer.userId];
  }

  /** 용이끼리 탭 목록: 내 매물과 구하기에 걸린 거래들 (거래 id가 이야기의 참조 id). */
  private async peerThreadRefs(userId: string): Promise<string[]> {
    const [ls, ws] = await Promise.all([this.repo.listingsOfUser(userId), this.repo.wantsOfUser(userId)]);
    return (await this.repo.dealsOfErrands([...ls.map((l) => l.errandId), ...ws.map((w) => w.errandId)])).map((d) => d.id);
  }

  /** 용이끼리 탭이 쓰는 재료 (보는 사람의 눈). 내 거래가 아니면 undefined. 한계 가격은 읽지 않는다 (공개 가격과 맞춘 가격뿐). */
  private async peerFacts(dealId: string, viewerUserId: string): Promise<PeerThreadFacts | undefined> {
    const deal = await this.repo.deal(dealId);
    if (deal === undefined) return undefined;
    const [seller, buyer, listing] = await Promise.all([this.errands.find(deal.sellerErrandId), this.errands.find(deal.buyerErrandId), this.repo.listing(deal.listingId)]);
    if (seller === null || buyer === null || listing === undefined) return undefined;
    const side: PeerSide | undefined = seller.userId === viewerUserId ? "seller" : buyer.userId === viewerUserId ? "buyer" : undefined;
    if (side === undefined) return undefined;
    const otherUser = side === "seller" ? buyer.userId : seller.userId;
    const status = peerStatusOf(side, deal.status, deal.failReason);
    const proposed = deal.status !== "matched" && deal.status !== "failed";
    const [theirs, photos, mine, others] = await Promise.all([
      this.peer.peerView(otherUser, "market"),
      this.photoRefs((listing.photoIds as string[]).slice(0, 1)),
      status === "haggling" ? this.repo.latestOffer(deal.id, side) : Promise.resolve(undefined),
      status === "haggling" ? this.repo.latestOffer(deal.id, side === "seller" ? "buyer" : "seller") : Promise.resolve(undefined),
    ]);
    const photoUrl = photos[0]?.url;
    // 끝남 탭 까닭 줄 (DR-111): 확인 기한을 놓친 쪽에게만 "이대로 팔래를 2시간 안에 안 눌러서 끝났어요" (구매자 "이걸로 살래를")
    const endReason = deal.status === "failed" && deal.failReason === "expired_" + side ? (side === "seller" ? "이대로 팔래를" : "이걸로 살래를") + " 2시간 안에 안 눌러서 끝났어요" : undefined;
    return {
      viewerErrandId: side === "seller" ? seller.id : buyer.id,
      role: side,
      theirs: { name: theirs.yongiName, species: theirs.species },
      status,
      kindLabel: kindLabelOf(side, status),
      itemTitle: listing.title,
      ...(listing.area.trim() === "" ? {} : { place: listing.area }),
      ...(endReason === undefined ? {} : { endReason }),
      summary: buildPeerSummary({
        side,
        status,
        title: listing.title,
        priceShownAokrw: listing.priceShown,
        agreedAokrw: proposed ? deal.price : null,
        area: listing.area,
        ...(photoUrl === undefined ? {} : { photoUrl }),
        offers: { ...(mine?.price == null ? {} : { mineAokrw: mine.price }), ...(others?.price == null ? {} : { theirsAokrw: others.price }) },
      }),
    };
  }

  // ============================================================ 심부름 목록의 중고 줄 (DR-110, DR-111, DR-112)

  /** 심부름 목록이 묻는다 (errands는 market에 기대지 않는다: 사건으로 묻고 답을 받는다). 내 판매, 구매 심부름만 답한다. */
  @OnEvent(EVENTS.errandMarketFacts)
  async onErrandMarketFacts(query: ErrandMarketFactsQuery): Promise<Map<string, MarketErrandFacts>> {
    return await this.errandFacts(query.userId, query.errands);
  }

  /**
   * 심부름 하나하나의 중고 사정 (보는 사람 = 심부름 주인). 지금 거래는 그 심부름의 가장 나중 거래다. 최고가는 내 구하기의 것만 (내 화면에만 보인다, DR-110).
   * 상대의 한계 가격은 읽지 않는다. 흥정 중 상대 값은 상대가 이미 이야기에서 부른 값(deal_offers)뿐이다.
   */
  async errandFacts(userId: string, errands: readonly ErrandRecord[]): Promise<Map<string, MarketErrandFacts>> {
    const out = new Map<string, MarketErrandFacts>();
    const mine = errands.filter((e) => e.userId === userId && (e.kind === "sell" || e.kind === "buy"));
    if (mine.length === 0) return out;
    try {
      return await this.errandFactsOf(mine, userId, out);
    } catch (error) {
      // 공용 조회가 안 되면 중고 사실 없이 (목록은 일반 줄로 그린다): 목록 전체가 실패하지 않게
      this.logger.warn("중고 줄 재료를 못 읽었다 user=" + userId + " " + errText(error));
      return new Map();
    }
  }

  private async errandFactsOf(mine: readonly ErrandRecord[], userId: string, out: Map<string, MarketErrandFacts>): Promise<Map<string, MarketErrandFacts>> {
    const [ls, ws, deals] = await Promise.all([this.repo.listingsOfUser(userId), this.repo.wantsOfUser(userId), this.repo.dealsOfErrands(mine.map((e) => e.id))]);
    const now = this.clock.nowMs();
    // 쿼리를 심부름마다 차례로 하지 않는다: 먼저 거래, 매물을 묶어 정하고, 사진은 한 번에, 나머지(상대, 이야기, 상대 제시가)는 심부름끼리 나란히 묻는다
    const plans = mine.flatMap((errand) => {
      const side: Side = errand.kind === "sell" ? "seller" : "buyer";
      const listing = side === "seller" ? ls.find((l) => l.errandId === errand.id) : undefined;
      const want = side === "buyer" ? ws.find((w) => w.errandId === errand.id) : undefined;
      if (listing === undefined && want === undefined) return [];
      const own = (listing ?? want) as ListingRow | WantRow;
      const ofErrand = deals.filter((d) => (side === "seller" ? d.sellerErrandId : d.buyerErrandId) === errand.id).sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
      const latest = ofErrand[0];
      const live = latest !== undefined && !["failed", "refunded"].includes(latest.status) && (own.status === "matched" || own.status === "sold" || own.status === "bought");
      return [{ errand, side, listing, want, own, deals: ofErrand, current: live ? latest : undefined }];
    });
    const dealListings = new Map(
      (await this.repo.listingsByIds([...new Set(plans.flatMap((p) => (p.side === "buyer" && p.current !== undefined ? [p.current.listingId] : [])))])).map((l) => [l.id, l]),
    );
    const listingOf = (p: (typeof plans)[number]): ListingRow | undefined => (p.current === undefined || p.side === "seller" ? p.listing : dealListings.get(p.current.listingId));
    const firstPhotos = [...new Set(plans.flatMap((p) => ((listingOf(p)?.photoIds as string[] | undefined) ?? []).slice(0, 1)))];
    // 사진 서명이 안 되면 사진 없이 (줄은 아이콘 상자로 그린다)
    const photos = new Map((await this.photoRefs(firstPhotos).catch((error: unknown) => (this.logger.warn("중고 줄 사진을 못 읽었다 " + errText(error)), [] as PhotoRef[]))).map((r) => [r.id, r]));
    const settled = await Promise.allSettled(
      plans.map(async (p) => {
        const dealListing = listingOf(p);
        const firstPhoto = ((dealListing?.photoIds as string[] | undefined) ?? [])[0];
        return await this.errandFactOf(p, dealListing, firstPhoto === undefined ? undefined : photos.get(firstPhoto), now);
      }),
    );
    settled.forEach((r, i) => {
      const errandId = (plans[i] as (typeof plans)[number]).errand.id;
      if (r.status === "fulfilled") out.set(errandId, r.value);
      else this.logger.warn("중고 줄 재료를 못 만들었다 errand=" + errandId + " " + errText(r.reason));
    });
    return out;
  }

  private async errandFactOf(
    p: { errand: ErrandRecord; side: Side; listing: ListingRow | undefined; want: WantRow | undefined; own: ListingRow | WantRow; deals: readonly DealRow[]; current: DealRow | undefined },
    dealListing: ListingRow | undefined,
    thumb: PhotoRef | undefined,
    now: number,
  ): Promise<MarketErrandFacts> {
    const { errand, side, listing, want, own, current } = p;
    const ownStatus = own.status;
    const stage = this.marketStage(side, ownStatus, current, p.deals, errand, now);
    const [other, thread, theirOffer] = await Promise.all([
      current === undefined ? undefined : (side === "seller" ? this.buyerUserOf(current) : this.sellerUserOf(current)).then((u) => this.peer.peerView(u, "market")),
      current === undefined ? undefined : this.peer.threadByRef("market", current.id),
      stage === "haggling" && current !== undefined ? this.repo.latestOffer(current.id, side === "seller" ? "buyer" : "seller") : undefined,
    ]);
    const agreed = current !== undefined && current.status !== "matched" && current.price !== null;
    const price: { priceAokrw?: bigint; ceiling?: boolean } = agreed
      ? { priceAokrw: current.price as bigint }
      : side === "seller"
        ? { priceAokrw: (listing as ListingRow).priceShown }
        : { priceAokrw: this.unseal((want as WantRow).ceilingEnc), ceiling: true };
    const open = ownStatus === "draft" || ownStatus === "listed" || ownStatus === "wanting" || (ownStatus === "matched" && current?.status === "matched");
    const locked = ownStatus === "matched" && current !== undefined && current.status !== "matched" && !["released", "failed", "refunded"].includes(current.status);
    const changed = Math.max(current?.updatedAt.getTime() ?? 0, errand.updatedAtMs ?? 0, own.createdAt.getTime());
    return {
      side,
      title: dealListing?.title ?? (want as WantRow).summary,
      stage,
      needsYou: this.marketNeedsYou(side, current, stage),
      ...price,
      ...(other === undefined ? {} : { peerName: other.yongiName }),
      ...(theirOffer?.price == null ? {} : { theirOfferAokrw: theirOffer.price }),
      ...(current?.meetAt == null ? {} : { meetAtMs: current.meetAt.getTime() }),
      ...(current?.place == null ? {} : { place: current.place }),
      openedAtMs: own.createdAt.getTime(),
      changedAtMs: changed,
      ...(thumb === undefined ? {} : { thumb }),
      ...(thread === undefined ? {} : { threadId: thread.id }),
      ...(listing === undefined ? {} : { listingId: listing.id }),
      ...(want === undefined ? {} : { wantId: want.id }),
      withdrawable: open && stage !== "withdrawn" && stage !== "closed",
      locked,
      // "환불됐어요"는 돈이 실제로 돌아온 때만 (심부름 환불 영수증, 거래 refunded). 늦은 결제(latePaymentAt)는 아직 돌려보내는 중이라 아니다
      ...(stage === "closed" && (errand.refunded === true || p.deals.some((d) => d.status === "refunded")) ? { refunded: true as const } : {}),
    };
  }

  private async sellerUserOf(deal: DealRow): Promise<string> {
    const e = await this.errands.find(deal.sellerErrandId);
    if (e === null) throw new AppError("INTERNAL", "거래의 판매 쪽이 없다");
    return e.userId;
  }

  private async buyerUserOf(deal: DealRow): Promise<string> {
    const e = await this.errands.find(deal.buyerErrandId);
    if (e === null) throw new AppError("INTERNAL", "거래의 구매 쪽이 없다");
    return e.userId;
  }

  /** 단계 (DR-110 표). 약속한 날(한국 날짜)이 오늘이면 dealday. 구매자는 건넴 뒤 받았어를 누를 차례라 dealday로 둔다 */
  private marketStage(side: Side, ownStatus: string, deal: DealRow | undefined, history: readonly DealRow[], errand: ErrandRecord, now: number): MarketStage {
    if (ownStatus === "draft") return "draft";
    // 내렸어요는 사용자가 내린 것만 (withdrawListing, withdrawWant). 서버도 매물, 구하기를 withdrawn으로 닫는다: 노쇼, 판정 환불(settleRefunded),
    // 결제 뒤 열지 못해 접힘(failPaid, failReason deadline), 접힌 거래에 늦게 들어온 결제(handleLatePayment, latePaymentAt). 그 줄은 닫힌 줄이다
    if (ownStatus === "withdrawn") {
      // 결제 뒤 접힘과 늦은 결제는 구하기만 닫는다 (매물은 다시 열린다: 그 뒤 판매자가 내리면 내렸어요다)
      const byServer = errand.refunded === true || history.some((d) => d.status === "refunded" || (side === "buyer" && ((d.status === "failed" && d.failReason === "deadline") || d.latePaymentAt !== null)));
      return byServer ? "closed" : "withdrawn";
    }
    if (deal === undefined) {
      if (ownStatus === "listed" || ownStatus === "wanting") return "searching";
      if (ownStatus === "sold" || ownStatus === "bought") return "done";
      return errand.status === "done" ? "done" : "closed";
    }
    const today = deal.meetAt !== null && kstDayStartMs(deal.meetAt.getTime()) === kstDayStartMs(now);
    switch (deal.status) {
      case "matched":
        return "haggling";
      case "proposed":
      case "seller_agreed":
        return "agreed";
      case "funded":
        return today ? "dealday" : "funded";
      case "handed":
        return side === "seller" ? "handed" : "dealday";
      case "received":
        return "handed";
      case "disputed":
        return "checking";
      case "released":
        return "done";
      default:
        return "closed";
    }
  }

  /** 내 확인이 필요한가: 판매자 확인(proposed), 구매자 결제(seller_agreed), 약속한 날, 구매자가 받았어를 누를 차례 */
  private marketNeedsYou(side: Side, deal: DealRow | undefined, stage: MarketStage): boolean {
    if (deal === undefined) return false;
    if (deal.status === "proposed") return side === "seller";
    if (deal.status === "seller_agreed") return side === "buyer";
    return stage === "dealday";
  }

  /**
   * 용이끼리 진행 중 탭 맨 아래 "상대 찾는 중" 줄 (DR-111): 올려 둔 매물(listed), 걸어 둔 구하기(wanting). 둘째 줄 "중고 팔기 · 40,000원",
   * 구하기 "중고 구하기 · 30만 원까지" (최고가는 내 화면에만).
   */
  async waitingOf(userId: string): Promise<PeerWaitingView[]> {
    const [ls, ws] = await Promise.all([this.repo.listingsOfUser(userId), this.repo.wantsOfUser(userId)]);
    const now = this.clock.nowMs();
    const listed = ls.filter((x) => x.status === "listed");
    // 사진은 한 번에 묻는다 (매물마다 묻지 않는다)
    const refs = await this.photoRefs([...new Set(listed.flatMap((l) => (l.photoIds as string[]).slice(0, 1)))]).catch((error: unknown) => (this.logger.warn("상대 찾는 중 줄 사진을 못 읽었다 " + errText(error)), [] as PhotoRef[]));
    const photos = new Map(refs.map((r) => [r.id, r]));
    const rows: PeerWaitingView[] = [];
    for (const l of listed) {
      const first = (l.photoIds as string[])[0];
      const photo = first === undefined ? undefined : photos.get(first);
      rows.push({ errandId: l.errandId, kind: "sell", title: l.title, sub: "중고 팔기 · " + formatWon(l.priceShown), daysLabel: daysLabel(l.createdAt.getTime(), now), ...(photo === undefined ? {} : { photoUrl: photo.url }), updatedAtMs: l.createdAt.getTime() });
    }
    for (const w of ws.filter((x) => x.status === "wanting")) {
      rows.push({ errandId: w.errandId, kind: "buy", title: w.summary, sub: "중고 구하기 · " + ceilingText(this.unseal(w.ceilingEnc)), daysLabel: daysLabel(w.createdAt.getTime(), now), updatedAtMs: w.createdAt.getTime() });
    }
    return rows;
  }

  /**
   * 내리기 확인 카드 (DR-112, 모델 도구 market_takedown_card가 부른다). 아무것도 내리지 않는다: 카드만 만든다.
   * 고를 것: errandId가 없으면 열린 매물, 구하기가 하나일 때만. 성사 제안 뒤의 거래는 LOCKED (못 내린다).
   */
  async takedownCard(
    userId: string,
    errandId?: string,
  ): Promise<{ card: ConfirmCard; title: string } | { error: "NONE" | "CHOOSE_ONE" | "LOCKED"; side?: Side; phase?: "agreed" | "funded" | "handed" | "checking" | "closed"; myTurn?: boolean; candidates?: { errandId: string; title: string }[] }> {
    const [ls, ws] = await Promise.all([this.repo.listingsOfUser(userId), this.repo.wantsOfUser(userId)]);
    const openStatuses = ["draft", "listed", "wanting", "matched"];
    const items = [
      ...ls.filter((l) => openStatuses.includes(l.status)).map((l) => ({ errandId: l.errandId, title: l.title, side: "seller" as const })),
      ...ws.filter((w) => openStatuses.includes(w.status)).map((w) => ({ errandId: w.errandId, title: w.summary, side: "buyer" as const })),
    ];
    const pick = errandId === undefined ? (items.length === 1 ? items[0] : undefined) : items.find((i) => i.errandId === errandId);
    if (pick === undefined) return items.length === 0 ? { error: "NONE" } : { error: "CHOOSE_ONE", candidates: items.map((i) => ({ errandId: i.errandId, title: i.title })) };
    const errand = await this.mustErrand(pick.errandId);
    const facts = (await this.errandFacts(userId, [errand])).get(errand.id);
    if (facts === undefined) return { error: "NONE" };
    if (facts.locked || !facts.withdrawable) {
      // 성사 제안과 결제 사이(agreed)는 돈이 아직 안 맡겨졌다: 확인 카드 차례인 쪽이 안 팔래, 안 살래로 끝내거나 기한이 지나면 끝난다.
      // 못 만났어, 못 받았어는 돈이 맡겨진 뒤(funded부터)의 길이다
      // 건넨 뒤(handed: 판매자 건넴, 구매자 받음)와 판정 중(checking)은 못 만났어, 못 받았어 길이 아니다
      const phase =
        facts.stage === "agreed" ? "agreed" : facts.stage === "withdrawn" || facts.stage === "closed" || facts.stage === "done" ? "closed" : facts.stage === "handed" ? "handed" : facts.stage === "checking" ? "checking" : "funded";
      return { error: "LOCKED", side: facts.side, phase, ...(phase === "agreed" ? { myTurn: facts.needsYou } : {}) };
    }
    const now = this.clock.nowMs();
    // "올린 지 N일": 목록의 "N일째"와 같은 셈 (한국 날짜, 올린 날 = 1일)
    const days = daysSinceOpened(facts.openedAtMs, now);
    const own = facts.side === "seller" ? ls.find((l) => l.errandId === errand.id) : undefined;
    const card = buildTakedownCard(errand, {
      side: facts.side,
      ...(facts.listingId === undefined ? {} : { listingId: facts.listingId }),
      ...(facts.wantId === undefined ? {} : { wantId: facts.wantId }),
      title: facts.title,
      ...(facts.thumb === undefined ? {} : { thumb: facts.thumb }),
      days,
      priceAokrw: own?.priceShown ?? facts.priceAokrw ?? 0n,
      ...(facts.stage === "haggling" && facts.peerName !== undefined ? { hagglingWith: facts.peerName } : {}),
    });
    return { card, title: facts.title };
  }

  /** 이 거래의 두 사용자 사이에 막기가 걸려 있나 (용이끼리 차례를 돌리기 전에 본다: 막힌 이야기는 모델을 부르지 않는다). */
  async isDealBlocked(dealId: string): Promise<boolean> {
    const participants = await this.participantsOf(dealId);
    return participants !== undefined && (await this.peer.isBlocked(participants[0], participants[1]));
  }

  private async mustDeal(dealId: string): Promise<DealRow> {
    const d = await this.repo.deal(dealId);
    if (d === undefined) throw new AppError("NOT_FOUND", "거래가 없다");
    return d;
  }

  private async ctx(deal: DealRow): Promise<Ctx> {
    const [listing, want, seller, buyer] = await Promise.all([this.repo.listing(deal.listingId), this.repo.want(deal.wantId), this.errands.find(deal.sellerErrandId), this.errands.find(deal.buyerErrandId)]);
    if (listing === undefined || want === undefined || seller === null || buyer === null) throw new AppError("INTERNAL", "거래의 한쪽이 없다");
    return { deal, listing, want, seller, buyer };
  }

  /** 상태 이동은 errands.applyEvent 하나로만. 표에 없는 이동은 기록만 하고 넘어간다 (거래 쪽이 원본이 아니라 체인이 원본). */
  private async apply(errandId: string, event: ErrandEvent): Promise<void> {
    try {
      await this.errands.applyEvent(errandId, event);
    } catch (error) {
      this.logger.warn("심부름 이동 실패 " + event.type + " " + errandId + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  /** 용이끼리 이야기에 시스템 줄을 적는다 (사람 말이 아님). 이야기가 없거나 실패해도 거래는 멈추지 않는다. */
  private async systemLine(dealId: string, text: string, meta?: LineMeta): Promise<void> {
    try {
      const thread = await this.peer.threadByRef("market", dealId);
      if (thread !== undefined) await this.peer.say(thread.id, { errandId: null, role: "system" }, text, meta === undefined ? {} : { meta });
    } catch (error) {
      this.logger.warn("이야기 시스템 줄 실패 deal=" + dealId + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  private talkQueue: Promise<void> = Promise.resolve();

  /** 용이끼리 이야기에 줄이 적히면 양쪽 대화의 짧은 진행 카드를 새 마지막 말로 바꾼다 (DR-88). 줄 적기를 기다리게 하지 않는다. */
  @OnEvent(EVENTS.peerLine)
  onPeerLine(event: PeerLineEvent): void {
    this.talkQueue = this.talkQueue.then(() => this.publishTalk(event.threadId));
  }

  /**
   * 진행 카드 (같은 errandId면 앱이 그 자리에서 바꾼다): 제목 상대 이름, 상대 종, threadId, 마지막 말 하나.
   * 줄은 이미 한계 가격을 가린 글이고, 이 카드에도 최저가와 최고가는 없다. 매칭 직후와 성사가 제안 중일 때만 (그 뒤는 거래 카드들이 이어받는다).
   */
  async publishTalk(threadId: string): Promise<void> {
    try {
      const thread = await this.peer.thread(threadId);
      if (thread.template !== "market") return;
      const ctx = await this.ctx(await this.mustDeal(thread.refId));
      // 판매자가 이대로 팔래를 누르면(seller_agreed) 거래 카드들이 이어받아 이 카드는 접힌다 (publishTalkEnded, DR-95): 그 뒤 말로 접힌 카드를 되살리지 않는다
      if (ctx.deal.status !== "matched" && ctx.deal.status !== "proposed") return;
      const thumb = (await this.photoRefs((ctx.listing.photoIds as string[]).slice(0, 1)))[0];
      for (const [mine, other] of [[ctx.seller, ctx.buyer], [ctx.buyer, ctx.seller]] as const) {
        const last = (await this.peer.lines(threadId, mine.id)).filter((line) => line.from !== "system").slice(-1);
        if (last.length === 0) continue;
        const view = await this.peer.peerView(other.userId, "market");
        // 보내기 직전에 거래 상태를 다시 본다: 기다리는 동안 성사 제안이나 확인이 지나갔으면 이 줄은 더 이상 이야기 중이 아니다 (늦은 줄이 거래 줄을 되돌리지 않게)
        const status = (await this.mustDeal(thread.refId)).status;
        if (status !== "matched" && status !== "proposed") return;
        // 판매자는 성사 제안(proposed)이 오면 눌러야 할 확인 카드가 있다: 이야기 줄이 그 카드를 가리지 않게 보내지 않는다 (DR-98)
        if (status === "proposed" && mine.id === ctx.seller.id) continue;
        const live = this.cards.peerTalkLive(await this.mustErrand(mine.id), {
          itemKey: mine.id === ctx.seller.id ? ctx.listing.id : ctx.want.id,
          dealId: ctx.deal.id,
          threadId,
          peerName: view.yongiName,
          peerSpecies: view.species,
          listingTitle: ctx.listing.title,
          lines: last,
          ...(thumb === undefined ? {} : { thumb }),
        });
        this.publish(mine.userId, { type: "live_card", live });
      }
    } catch (error) {
      this.logger.warn("용이끼리 진행 카드 실패 thread=" + threadId + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  /**
   * 용이끼리 진행 카드를 끝남 모양으로 접는다 (DR-95): 같은 errandId라 앱이 그 자리에서 바꾼다. 양쪽 대화에 보낸다.
   * 이야기가 없는 거래(옛 행)는 건너뛴다. 실패해도 거래 흐름을 멈추지 않는다.
   */
  private async publishTalkEnded(ctx: Ctx, reason: "agreed" | "mismatch" | "closed", own: Partial<Record<Side, MarketFold>> = {}, foldReason?: "mismatch" | "listingWithdrawn" | "wantWithdrawn"): Promise<void> {
    try {
      const thread = await this.peer.threadByRef("market", ctx.deal.id);
      const thumb = (await this.photoRefs((ctx.listing.photoIds as string[]).slice(0, 1)))[0];
      for (const [mine, other] of [[ctx.seller, ctx.buyer], [ctx.buyer, ctx.seller]] as const) {
        const side: Side = mine.id === ctx.seller.id ? "seller" : "buyer";
        // 이 쪽 사람이 직접 한 일(팔기로, 안 팔기로, 지난 확인)은 이야기 끝 줄 대신 그 줄이 대신한다 (DR-98)
        const ownFold = own[side];
        if (ownFold !== undefined) {
          await this.publishFold(mine, this.itemOf(ctx, side, ownFold));
          continue;
        }
        const view = await this.peer.peerView(other.userId, "market");
        const live = this.cards.peerEndedLive(await this.mustErrand(mine.id), {
          itemKey: side === "seller" ? ctx.listing.id : ctx.want.id,
          dealId: ctx.deal.id,
          ...(thread === undefined ? {} : { threadId: thread.id }),
          peerName: view.yongiName,
          peerSpecies: view.species,
          listingTitle: ctx.listing.title,
          reason,
          ...(foldReason === undefined ? {} : { foldReason }),
          ...(thumb === undefined ? {} : { thumb }),
        });
        this.publish(mine.userId, { type: "live_card", live });
      }
    } catch (error) {
      this.logger.warn("용이끼리 끝남 카드 실패 deal=" + ctx.deal.id + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  /** 이 거래에서 한 쪽의 물건 줄 (DR-98): 키는 판매 쪽 매물 id, 구매 쪽 구함 id, 제목은 매물 제목. */
  private itemOf(ctx: Ctx, side: Side, fold: MarketFold, live?: boolean): FoldItem {
    return { itemKey: side === "seller" ? ctx.listing.id : ctx.want.id, title: ctx.listing.title, fold, photoIds: ctx.listing.photoIds as string[], ...(live === true ? { live } : {}) };
  }

  /**
   * 물건의 지금 줄 하나를 그 사람 대화에 보낸다 (DR-98, 접힌 줄만 싣는 진행 카드). 앱이 같은 물건의 옛 줄을 빼고 맨 아래에 그린다.
   * 줄을 못 보내도 거래 흐름은 멈추지 않는다.
   */
  private async publishFold(errand: ErrandRecord, item: FoldItem): Promise<void> {
    try {
      const { photoIds, ...rest } = item;
      const thumb = (await this.photoRefs((photoIds ?? []).slice(0, 1)))[0]; // 같은 물건은 같은 그림 (DR-103): 그 매물의 사진 한 장
      this.publish(errand.userId, { type: "live_card", live: this.cards.marketFoldLive(errand, { ...rest, ...(thumb === undefined ? {} : { thumb }) }) });
    } catch (error) {
      this.logger.warn("접힌 줄 실패 errand=" + errand.id + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  private async publishFoldBoth(ctx: Ctx, fold: MarketFold): Promise<void> {
    await this.publishFold(ctx.seller, this.itemOf(ctx, "seller", fold));
    await this.publishFold(ctx.buyer, this.itemOf(ctx, "buyer", fold));
  }

  private publish(userId: string, event: ChatEvent): void {
    this.events.emit(EVENTS.chatPublish, { userId, event });
  }

  private async push(userId: string, kind: NotificationKind, key: string, copy: PushCopy, errandId: string): Promise<void> {
    try {
      await this.notifications.send(userId, kind, key, { title: copy.title, body: copy.body, deepLink: "yongi://errands/" + errandId });
    } catch (error) {
      this.logger.warn("푸시 실패 " + kind + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    try {
      const photos = await this.repo.photosOfUser(event.userId);
      if (this.photos !== null) for (const p of photos) await this.photos.delete(p.objectKey);
      await this.repo.deletePhotosOfUser(event.userId);
      await this.repo.deleteWantsOfUser(event.userId);
      await this.repo.deleteListingsOfUser(event.userId);
    } catch (error) {
      this.logger.error("중고 데이터 정리 실패: " + (error instanceof Error ? error.message : String(error)));
    }
  }
}
