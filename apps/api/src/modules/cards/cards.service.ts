import { Inject, Injectable } from "@nestjs/common";
import type { AppErrorCode, ChatEvent, ConfirmCard, ErrandView, FactLine, LiveCardView } from "@yongi/shared";
import { AppError, formatDayLabel, formatKstDate, formatKstTime, formatWon, withParticle } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { sha256Hex } from "../../common/crypto";
import { ConsentService } from "../consent/consent.service";
import type { ConsentAction } from "../consent/consent.service";
import { UsersService } from "../users/users.service";
import { buildBlockedCard } from "./blocked-card";
import { buildSteps } from "./detail-steps";
import type { StepEvent } from "./detail-steps";
import { buildLiveCard, buildRating, buildResult, LIVE_NOTES, listTitle, refundedText, shopNameOf } from "./live-card";
import { trainCardLines, trainFactsOf, trainOptionsCard, trainSubtitle, trainTitle } from "./train-cards";
import { reservationPayCard, reservationWhenText, reserveNoSeatCard, reserveOptionsCard } from "./reserve-cards";
import { subscriptionCancelCard, subscriptionRoundCard, subscriptionStartCard } from "./subscription-cards";
import type { LiveExtras, LiveMode } from "./live-card";
import type { BlockedContext } from "./blocked-card";
import { callConfirmCard, callOutsideHoursCard } from "./call-cards";
import { buildDealDayLive, buildMarketFoldLive, buildDealDoneCard, buildDealSellerCard, buildPeerEndedLive, buildPeerTalkLive, buildSellDraftCard, buildWantDraftCard, overlayDealBuyerCard } from "./market-cards";
import type { DealBuyerData, DealDayData, DealDoneData, DealSellerData, MarketFoldLiveData, PeerEndedData, PeerTalkData, SellDraftData, WantDraftData } from "./market-cards";
import { KIND_ICON, StoredCallSchema, StoredQuoteSchema } from "./errand-record";
import { KIND_LABEL, TIMED_KINDS, marketAmountText, marketDetailLines, marketRowText, withdrawSheet } from "./market-view";
import type { MarketErrandFacts } from "./market-view";
import type { StoredCall } from "./errand-record";
import type { ErrandRecord, StoredQuote } from "./errand-record";

const CANCEL_NOUN: Record<string, string> = { order: "주문", reservation: "예약", subscription_charge: "결제", train: "예매" };

/** 내역 행 오른쪽 글 (DR-33 표, DECISIONS.md): 상위 상태 하나당 꼬리표 하나. 진행 하위(서명 기다림, 가는 중, 밖에서 기다림)는 꼬리표가 아니라 `live.note`다. `draft`는 표에 없어 `planning`과 같은 글이다. */
const STATUS_TAGS: Record<ErrandRecord["status"], { label: string; tone: "muted" | "danger" | "accent" }> = {
  draft: { label: "준비 중", tone: "muted" },
  planning: { label: "준비 중", tone: "muted" },
  awaiting_confirm: { label: "확인 기다림", tone: "muted" },
  running: { label: "하는 중", tone: "muted" },
  waiting_external: { label: "밖에서 기다림", tone: "muted" },
  needs_info: { label: "물어볼 게 있음", tone: "muted" },
  done: { label: "다녀옴", tone: "muted" },
  failed: { label: "못 감", tone: "danger" },
  blocked: { label: "막혔어요", tone: "danger" },
  cancelled: { label: "취소됨", tone: "muted" },
};
/** 환불된 심부름의 보조 꼬리표 (DR-33). */
const REFUNDED_TAG = { label: "환불됨", tone: "muted" } as const;
const STRUCK: ReadonlySet<ErrandRecord["status"]> = new Set(["blocked", "failed", "cancelled"]);
/** 예약 상세의 부제 ("12월 4일 금요일 저녁 7시, 4명")와 환불 기한. */
function reservationFacts(quote: StoredQuote): { subtitle?: string; deadlineMs?: number } {
  const when = quote.quoteParams?.["startAtMs"];
  const party = quote.quoteParams?.["partySize"];
  return {
    ...(typeof when === "number" && typeof party === "number" ? { subtitle: reservationWhenText(when) + ", " + String(party) + "명" } : {}),
    ...(quote.refundDeadlineMs !== undefined && quote.refundDeadlineMs > 0 ? { deadlineMs: quote.refundDeadlineMs } : {}),
  };
}
const LIVE: ReadonlySet<ErrandRecord["status"]> = new Set(["running", "waiting_external"]);

function liveNote(errand: ErrandRecord): string {
  if (errand.status === "waiting_external") return LIVE_NOTES.waiting;
  if (errand.substep === "signing") return LIVE_NOTES.signing;
  if (errand.substep === "submitted") return LIVE_NOTES.checking;
  return LIVE_NOTES.going;
}

/**
 * 화면에 그대로 찍히는 글 만들기 (cards.md): 확인 카드, 심부름 보기. 카드 글과 버튼 동작은 이 모듈 한 곳에서만 만든다.
 * 금액과 받는 곳은 견적에서만 (LLM 글을 카드에 넣지 않는다). 날짜, 금액 글은 shared 함수로.
 * 이 단계(1a)에서 만드는 카드는 결제 확인(pay)과 취소(cancel)다. 전화, 한도, 막힘, 결과, 진행 카드는 단계 2 이후 시안과 함께.
 */
@Injectable()
export class CardsService {
  constructor(
    @Inject(ConsentService) private readonly consent: ConsentService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * 카드에 보인 값의 해시 (확인 토큰이 묶는다). 같은 입력은 항상 같은 해시고, 카드에 보이는 값(행동, 금액, 서비스, 줄, 견적 해시, 제목)이
   * 바뀌면 달라진다. consent.consume이 이 값을 지금 서버가 다시 계산해 맞춰 본다.
   */
  payloadHash(errand: ErrandRecord, action: ConsentAction, variant?: string): string {
    const quote = this.quoteOf(errand);
    const canonical = JSON.stringify({
      action,
      // 같은 행동의 카드가 둘 이상의 모양일 때(취소: 환불 있음, 환불 없음) 모양도 묶는다: 카드를 낸 뒤 모양이 바뀌면 옛 토큰은 거절된다
      ...(variant === undefined ? {} : { variant }),
      errandId: errand.id,
      serviceId: errand.serviceId,
      title: quote.title,
      serviceName: quote.serviceName,
      amountAokrw: quote.amountAokrw,
      quoteHash: quote.quoteHash.toLowerCase(),
      lines: quote.lines.map((l) => [l.label, l.qty, l.unitAokrw, l.amountAokrw]),
    });
    return sha256Hex(canonical);
  }

  /** 전화 심부름의 저장된 계획 (없으면 undefined). */
  callOf(errand: ErrandRecord): StoredCall | undefined {
    const parsed = StoredCallSchema.safeParse(errand.quote);
    return parsed.success ? parsed.data.call : undefined;
  }

  /**
   * 전화 확인 카드의 내용 해시 (확인 토큰이 묶는다): 받는 곳, 물어볼 것, 보이는 번호에 (미뤄 걸 때) 다시 걸 시각을 더한다 (CallBlocked 메모).
   * 같은 입력은 늘 같은 해시다. consent.consume이 지금 서버가 다시 계산해 맞춰 본다.
   */
  callPayloadHash(errand: ErrandRecord, startAtMs?: number): string {
    const call = this.callOf(errand);
    if (call === undefined) throw new AppError("INTERNAL", "전화 심부름에 계획이 없다 (카드를 만들 수 없다)");
    return sha256Hex(
      JSON.stringify({
        action: "call",
        errandId: errand.id,
        numberId: call.numberId,
        placeRef: call.placeRef,
        label: call.label,
        numberDisplay: call.numberDisplay,
        mode: call.mode,
        purpose: call.purpose,
        questions: call.questions.map((q) => [q.id, q.text]),
        caller: "company",
        // 카드에 보인 체크 칸 (이름과 값의 해시): 칸이 바뀌면 토큰이 맞지 않는다. 켠 항목은 누를 때 정해지므로 묶지 않고 확인할 때 이 칸의 부분집합인지 본다
        share: (call.share ?? []).map((s) => [s.key, s.label, sha256Hex(s.enc)]),
        handoff: call.handoff === true,
        startAtMs: startAtMs ?? null,
      }),
    );
  }

  /** 걸기 전 확인 카드와 확인 토큰. `startAtMs`가 있으면 시간대 밖이라 그 시각에 거는 카드 (`nowMs`는 오늘인지 내일인지 글을 위한 지금). */
  async callConfirm(errand: ErrandRecord, options: { startAtMs?: number; nowMs?: number } = {}): Promise<ConfirmCard> {
    const call = this.callOf(errand);
    if (call === undefined) throw new AppError("INTERNAL", "전화 심부름에 계획이 없다 (카드를 만들 수 없다)");
    const { token, expiresAtMs } = await this.consent.issue({
      userId: errand.userId,
      errandId: errand.id,
      action: "call",
      payloadHash: this.callPayloadHash(errand, options.startAtMs),
    });
    return options.startAtMs === undefined ? callConfirmCard(errand, call, token, expiresAtMs) : callOutsideHoursCard(errand, call, options.startAtMs, options.nowMs ?? this.clock.nowMs(), token, expiresAtMs);
  }

  /**
   * 확인 카드와 확인 토큰 (카드 안 토큰은 consent.issue가 발급한 것). 서버 멈춤이면 카드를 만들지 않는 것은 errand-actions 몫이다.
   * `withinPermission`: 호출한 쪽이 한도 안(dry run 통과)임을 확인했을 때만 방패 문장을 붙인다 (체인이 실제로 막는 경우에만 방패, CLAUDE.md 11).
   */
  async confirm(errand: ErrandRecord, action: "pay" | "cancel" | "limit", options: { withinPermission?: boolean; noRefund?: boolean } = {}): Promise<ConfirmCard> {
    const quote = this.quoteOf(errand);
    const { token, expiresAtMs } = await this.consent.issue({
      userId: errand.userId,
      errandId: errand.id,
      action,
      payloadHash: this.payloadHash(errand, action, action === "cancel" && options.noRefund === true ? "no-refund" : undefined),
    });
    if (action === "limit") {
      if (quote.subscriptionPlan === undefined) throw new AppError("INTERNAL", "구독 계획이 없는 심부름이라 구독 시작 카드를 만들 수 없다");
      return subscriptionStartCard({ errandId: errand.id, plan: quote.subscriptionPlan, token, expiresAtMs });
    }
    if (action === "pay") return this.payCard(errand, quote, token, expiresAtMs, options.withinPermission === true);
    return options.noRefund === true ? this.lateCancelCard(errand, quote, token, expiresAtMs) : this.cancelCard(errand, quote, token, expiresAtMs);
  }

  /** 구독 그만두기 카드의 내용 해시: 구독과 시작 심부름에 묶인다 (심부름 취소 토큰으로는 못 그만두고, 이 토큰으로는 심부름을 못 취소한다). */
  subscriptionCancelPayloadHash(startErrandId: string, subscriptionId: string): string {
    return sha256Hex(JSON.stringify({ action: "cancel", kind: "subscription", errandId: startErrandId, subscriptionId }));
  }

  /** 구독 그만두기 확인 카드와 확인 토큰 (action cancel, 시작 심부름에 묶임). */
  async subscriptionCancel(input: { userId: string; startErrandId: string; subscriptionId: string; label: string; nextAtMs: number | null }): Promise<ConfirmCard> {
    const { token, expiresAtMs } = await this.consent.issue({
      userId: input.userId,
      errandId: input.startErrandId,
      action: "cancel",
      payloadHash: this.subscriptionCancelPayloadHash(input.startErrandId, input.subscriptionId),
    });
    return subscriptionCancelCard({ errandId: input.startErrandId, subscriptionId: input.subscriptionId, label: input.label, nextAtMs: input.nextAtMs, token, expiresAtMs });
  }

  /** 후보 목록 카드 (ReserveOptions 보드, 토큰 없음). agent가 후보 검색 결과로 부른다. */
  reserveOptions(input: Parameters<typeof reserveOptionsCard>[0]): ConfirmCard {
    return reserveOptionsCard(input);
  }

  /** 열차 후보 카드 (TrainPick 보드, 토큰 없음). agent가 열차 검색 결과로 부른다. */
  trainOptions(input: Parameters<typeof trainOptionsCard>[0]): ConfirmCard {
    return trainOptionsCard(input);
  }

  /**
  // ------------------------------------------------------------ 중고 (market.md, 시안 market 보드). 글은 market-cards.ts 한 곳에서만.

  /** 돈 없는 용이끼리 확인 토큰을 발급한다. 내용 해시는 심부름과 참조(매물, 구하기, 거래 id)에 묶인다. */
  private async issuePeerToken(errand: ErrandRecord, ref: string): Promise<{ token: string; expiresAtMs: number }> {
    return await this.consent.issue({ userId: errand.userId, errandId: errand.id, action: "peer", payloadHash: this.peerPayloadHash(errand, ref) });
  }

  /** consent.consume이 지금 다시 계산해 맞춰 본다 (errand-actions). */
  /** 돈 없는 용이끼리 확인 카드(매물 올리기 등)의 살아 있는 토큰을 지금 만료시킨다: 카드 내용이 바뀌기 전에 옛 카드의 올려 줘를 죽인다. */
  async expirePeerTokens(errandId: string): Promise<void> {
    await this.consent.expireLive(errandId, "peer");
  }

  peerPayloadHash(errand: ErrandRecord, ref: string): string {
    return sha256Hex(JSON.stringify({ action: "peer", errandId: errand.id, kind: errand.kind, ref }));
  }

  async sellDraftCard(errand: ErrandRecord, ref: string, data: SellDraftData): Promise<ConfirmCard> {
    const { token, expiresAtMs } = await this.issuePeerToken(errand, ref);
    return buildSellDraftCard(errand, ref, data, token, expiresAtMs);
  }

  async wantDraftCard(errand: ErrandRecord, ref: string, data: WantDraftData): Promise<ConfirmCard> {
    const { token, expiresAtMs } = await this.issuePeerToken(errand, ref);
    return buildWantDraftCard(errand, ref, data, token, expiresAtMs);
  }

  async dealSellerCard(errand: ErrandRecord, ref: string, data: DealSellerData): Promise<ConfirmCard> {
    const { token, expiresAtMs } = await this.issuePeerToken(errand, ref);
    return buildDealSellerCard(errand, data, token, expiresAtMs);
  }

  /** 구매자 결제 카드: 바탕은 보통 결제 카드(토큰은 pay, 해시는 견적의 quoteHash = MarketTerms 해시)고 글만 시안대로. */
  async dealBuyerCard(errand: ErrandRecord, data: DealBuyerData): Promise<ConfirmCard> {
    return overlayDealBuyerCard(await this.confirm(errand, "pay"), data);
  }

  /** 정산 끝 카드 (토큰 없음). */
  dealDoneCard(errand: ErrandRecord, data: DealDoneData): ConfirmCard {
    return buildDealDoneCard(errand, data);
  }

  peerEndedLive(errand: ErrandRecord, data: PeerEndedData): LiveCardView {
    return buildPeerEndedLive(errand, data);
  }

  peerTalkLive(errand: ErrandRecord, data: PeerTalkData): LiveCardView {
    return buildPeerTalkLive(errand, data);
  }

  /** 거래 날 큰 카드 (DR-103): 판매자 건넸어, 사는 쪽 받았어. 돈을 옮기지 않는다 (버튼은 서버의 거래 동작을 부를 뿐). */
  dealDayLive(errand: ErrandRecord, data: DealDayData): LiveCardView {
    return buildDealDayLive(errand, data);
  }

  /** 접힌 줄만 싣는 중고 진행 카드 (DR-98): 물건 상태가 바뀌는 순간에 보낸다. */
  marketFoldLive(errand: ErrandRecord, data: MarketFoldLiveData): LiveCardView {
    return buildMarketFoldLive(errand, data);
  }

  /**
   * 막힘 카드 (토큰 없음, 돈은 안 나갔다). 글과 줄은 시안 보드 그대로고 숫자는 `context`(체인에서 읽은 값)에서 온다.
   * 시안에 줄이 없는 경우는 줄을 만들지 않는다 (blocked-card.ts).
   */
  async blocked(errand: ErrandRecord, code: AppErrorCode, context: BlockedContext = {}): Promise<ConfirmCard> {
    const needsName = code === "CHAIN_PAUSED" && context.yongiName === undefined;
    const yongiName = needsName ? ((await this.users.get(errand.userId)).yongiName ?? undefined) : context.yongiName;
    return buildBlockedCard(errand, this.quoteOf(errand), code, yongiName === undefined ? context : { ...context, yongiName });
  }

  /** 진행 카드 (결제 중, 가게 기다림, 끝). 같은 errandId면 앱이 그 자리에서 바꾼다. */
  live(errand: ErrandRecord, mode: LiveMode, substep: string | null = errand.substep, extras: LiveExtras = {}): LiveCardView {
    return buildLiveCard(errand, this.quoteOf(errand), mode, substep, this.clock.nowMs(), extras);
  }

  /** 다녀옴 말풍선. 영수증 링크는 영수증이 있을 때만. */
  result(errand: ErrandRecord, hasReceipt: boolean): Extract<ChatEvent, { type: "result" }> {
    return buildResult(errand, this.quoteOf(errand), hasReceipt);
  }

  /** 평가 말풍선 (주문만, 아니면 null). */
  rating(errand: ErrandRecord): Extract<ChatEvent, { type: "rating" }> | null {
    return buildRating(errand);
  }

  /** 푸시 알림 본문용 (대화 말풍선에는 쓰지 않는다). */
  refundedSay(errand: ErrandRecord): string {
    return refundedText(this.quoteOf(errand), errand.kind);
  }

  /** 심부름 한 건의 화면 모양 (내역 행, 상세). `detail`은 상세에서만 (단계별 글은 심부름 종류 명세와 함께 단계 2). */
  view(errand: ErrandRecord, options: { detail?: boolean; events?: readonly StepEvent[]; refundReceipt?: { amount: string }; market?: MarketErrandFacts } = {}): ErrandView {
    if (options.market !== undefined && (errand.kind === "sell" || errand.kind === "buy")) return this.marketView(errand, options.market, options.detail === true);
    const quote = StoredQuoteSchema.safeParse(errand.quote);
    const call = this.callOf(errand);
    const train = quote.success && errand.kind === "train" ? trainFactsOf(quote.data) : undefined;
    // 제목 (Errands, Detail 보드): 예약 "강남 화로 예약", 구독 회차 "아침 커피 구독", 열차 "서울 → 부산"
    const title = quote.success ? (train !== undefined ? trainTitle(train) : listTitle(errand.kind, quote.data)) : call !== undefined ? call.label : "심부름";
    const rawSub = quote.success ? (quote.data.sub ?? "") : call !== undefined ? call.numberDisplay : "";
    const live = LIVE.has(errand.status);
    const reserved = quote.success && errand.kind === "reservation" ? reservationFacts(quote.data) : undefined;
    // 내역 행 부제 (Errands 보드): 하는 중 예약 "보증금 20,000원 들고 가는 중", 주문 "주문 서비스, 오후 12:10", 구독 회차 "정기 결제, 1주차", 한 번에 쓸 돈을 넘어 못 간 건 "한 번에 쓸 돈을 넘었어요" (PushMore 글)
    let sub = rawSub;
    if (quote.success) {
      if (live && errand.kind === "reservation" && errand.amountAokrw !== null) sub = "보증금 " + formatWon(errand.amountAokrw) + " 들고 가는 중";
      else if (errand.kind === "subscription_charge" && quote.data.subscription !== undefined) sub = "정기 결제, " + String(quote.data.subscription.round) + "주차";
      else if ((errand.status === "blocked" || errand.status === "failed") && (errand.errorCode === "CHAIN_PER_TX_LIMIT" || errand.errorCode === "CHAIN_SERVICE_PER_TX")) sub = "한 번에 쓸 돈을 넘었어요";
      else if ((errand.kind === "order" || errand.kind === "train") && rawSub === quote.data.serviceName) sub = rawSub + ", " + formatKstTime(errand.createdAtMs);
    }
    const icon = KIND_ICON[errand.kind];
    const view: ErrandView = {
      id: errand.id,
      kind: errand.kind,
      status: errand.status,
      icon,
      title,
      sub,
      statusTag: STATUS_TAGS[errand.status],
      struck: STRUCK.has(errand.status),
      dayLabel: formatDayLabel(errand.createdAtMs, this.clock.nowMs()),
      kindLabel: KIND_LABEL[errand.kind],
    };
    if (errand.amountAokrw !== null) view.amount = formatWon(errand.amountAokrw);
    // 하는 중 행의 한 줄 (DR-33): 서명 기다림, 확인하는 중, 가는 중(running), 도착해서 기다림(waiting_external)
    // 타이머(진행 카드)는 짧은 심부름(주문, 예약, 전화, 기차)만 (DR-110): 중고와 구독 줄에는 없다
    if (live && TIMED_KINDS.has(errand.kind)) view.live = { startedAtMs: errand.createdAtMs, note: liveNote(errand) };
    if (errand.refunded === true) view.amountTag = REFUNDED_TAG;
    if (options.detail === true) {
      // 줄 (Detail 보드): 예약의 "보증금 20,000원"은 값이 굵다. 열차는 칸 아래 "결제" 한 줄 (TrainTicket 보드, 열차 칸과 좌석 배정은 예매가 끝난 뒤의 값이라 여기 없다)
      const lines: FactLine[] =
        train !== undefined && quote.success
          ? [{ label: "결제", value: formatWon(BigInt(quote.data.amountAokrw)), tone: "strong" }]
          : quote.success
            ? quote.data.lines.map((l) => ({ label: l.label, value: formatWon(BigInt(l.amountAokrw)), ...(errand.kind === "reservation" ? { tone: "strong" as const } : {}) }))
            : [];
      const detail: NonNullable<ErrandView["detail"]> = {
        headerIcon: icon,
        subtitle: reserved?.subtitle ?? (train === undefined ? undefined : trainSubtitle(train)) ?? sub,
        steps: quote.success ? buildSteps(errand, quote.data, options.events ?? []) : [],
        lines,
        ...(train === undefined ? {} : { train: train.train }),
      };
      // 취소 조건 (Detail, TrainTicket 보드): 돈이 걸려 있는 동안만
      const active = errand.status === "running" || errand.status === "waiting_external" || errand.status === "done";
      if (active && reserved?.deadlineMs !== undefined) detail.condition = formatKstDate(reserved.deadlineMs) + "까지 취소하면 전부 내 지갑으로 돌아와요.";
      if (errand.kind === "train") {
        detail.mockNote = "연습 예매예요. 진짜 표가 아니에요";
        if (active) detail.condition = "출발 전에 취소하면 전부 내 지갑으로 돌아와요.";
      }
      // 환불된 돈 줄 (DetailRefund, DR-49): 환불 영수증이 있을 때만. 값은 영수증의 금액 글에서 부호만 뗀다
      if (options.refundReceipt !== undefined) detail.refund = { label: "돌려받음", value: options.refundReceipt.amount.replace(/^\+/, "") };
      view.detail = detail;
    }
    return view;
  }

  /**
   * 중고 줄 (DR-110, 2026-12-11b DECISIONS 1절): 제목은 물건 이름, 부제는 단계 글, 오른쪽 위 가격, 상태 꼬리표, 매물 사진. 타이머 없음.
   * "심부름" 제목과 주문용 부제("도착해서 기다리고 있어요")는 쓰지 않는다. 재료(`facts`)는 market이 심부름 주인의 눈으로 만든다.
   */
  private marketView(errand: ErrandRecord, facts: MarketErrandFacts, detail: boolean): ErrandView {
    const nowMs = this.clock.nowMs();
    const text = marketRowText(facts, nowMs);
    const amount = marketAmountText(facts);
    // 그 밖에 닫힌 줄(환불, 초안 그만둠 등)은 심부름 상태 꼬리표를 그대로 쓴다
    const tag = facts.stage === "closed" ? STATUS_TAGS[errand.status] : text.tag;
    const withdraw = facts.withdrawable && (facts.listingId !== undefined || facts.wantId !== undefined) ? { ...(facts.side === "seller" && facts.listingId !== undefined ? { listingId: facts.listingId } : { wantId: facts.wantId as string }), ...withdrawSheet(facts) } : undefined;
    const view: ErrandView = {
      id: errand.id,
      kind: errand.kind,
      status: errand.status,
      // 사진이 없으면 아이콘 상자: 구하기는 search (DR-110), 팔기는 tag
      icon: facts.side === "buyer" ? "search" : "tag",
      title: facts.title,
      sub: text.sub,
      statusTag: tag,
      // 내린 줄은 못 감이 아니다 (취소선 없음, DR-112). 그 밖에 닫힌 줄은 지금처럼
      struck: facts.stage === "closed" ? STRUCK.has(errand.status) : false,
      dayLabel: formatDayLabel(errand.createdAtMs, nowMs),
      kindLabel: KIND_LABEL[errand.kind],
      ...(amount === undefined ? {} : { amount }),
      ...(facts.thumb === undefined ? {} : { thumb: facts.thumb }),
      // 환불된 심부름은 다른 줄처럼 "환불됨" 보조 꼬리표 (DR-33)
      ...(errand.refunded === true ? { amountTag: REFUNDED_TAG } : {}),
      market: {
        side: facts.side,
        stage: facts.stage,
        needsYou: facts.needsYou,
        changedAtMs: facts.changedAtMs,
        ...(facts.stage === "haggling" && facts.threadId !== undefined ? { threadId: facts.threadId } : {}),
        ...(withdraw === undefined ? {} : { withdraw }),
        ...(facts.locked ? { withdrawLocked: true as const } : {}),
      },
    };
    if (detail) view.detail = { headerIcon: view.icon, subtitle: text.sub, steps: [], lines: marketDetailLines(facts, text.sub) };
    return view;
  }

  private payCard(errand: ErrandRecord, quote: StoredQuote, token: string, expiresAtMs: number, withinPermission: boolean): ConfirmCard {
    const total = BigInt(quote.amountAokrw);
    if (errand.kind === "subscription_charge" && quote.subscription !== undefined) {
      return subscriptionRoundCard({ errandId: errand.id, round: quote.subscription, amountAokrw: total, token, expiresAtMs, withinPermission });
    }
    const when = quote.quoteParams?.["startAtMs"];
    const party = quote.quoteParams?.["partySize"];
    if (errand.kind === "reservation" && typeof when === "number" && typeof party === "number") {
      // 자리 없음 대안 카드 (ReserveNoSeat 보드): 대안 시간으로 만든 심부름의 카드. 글은 견적에 묶여 있어 새 카드를 내도 같다
      if (quote.noSeat !== undefined) {
        return reserveNoSeatCard({ errandId: errand.id, ...quote.noSeat, altStartAtMs: when, partySize: party, depositAokrw: total, token, expiresAtMs, serviceName: quote.serviceName, withinPermission });
      }
      return reservationPayCard({ errandId: errand.id, shopName: shopNameOf(quote), startAtMs: when, partySize: party, depositAokrw: total, token, expiresAtMs, serviceName: quote.serviceName, withinPermission });
    }
    // 열차 (Train 보드): 열차 칸, 날짜, 좌석, 합계. 견적 글을 읽지 못하면 일반 줄로
    const train = errand.kind === "train" ? trainFactsOf(quote) : undefined;
    const lines: FactLine[] =
      train === undefined
        ? [
            ...quote.lines.map((l) => ({ label: l.label, value: formatWon(BigInt(l.amountAokrw)) })),
            { label: "합계", value: formatWon(total), tone: "strong" as const, divider: true },
          ]
        : trainCardLines(train, total);
    return {
      errandId: errand.id,
      action: "pay",
      variant: "pay",
      ...(train === undefined ? {} : { train: train.train }),
      // 시안 Confirm: "{가게}에서 9,500원이에용. 이대로 다녀올까용?" 가게 이름이 없으면 가게 부분만 뺀다. 열차는 시안 Train: "표 찾았어용. 이걸로 할까용?"
      say: errand.kind === "train" ? "표 찾았어용. 이걸로 할까용?" : (shopNameOf(quote) !== quote.serviceName ? shopNameOf(quote) + "에서 " : "") + formatWon(total) + "이에용. 이대로 다녀올까용?",
      lines,
      notes: withinPermission ? [{ icon: "shield", text: quote.serviceName + " 권한 안이에요", chain: true }] : [],
      primary: { label: errand.kind === "train" ? "이걸로 예매" : "다녀와", action: { do: "confirm" } },
      secondary: { label: errand.kind === "train" ? "다른 시간" : "바꿀래", action: { do: "focus" } },
      // 주문은 옵션을 바꿀 수 있다 (DR-70): 글자 버튼, 누르면 OrderDetail 시트. 담으면 같은 카드의 값과 토큰이 새로 난다
      // 고를 옵션이 없는 메뉴는 버튼을 숨긴다 (DR-101): 서버가 hasOptions를 카드에 준다
      ...(errand.kind === "order" && errand.status === "awaiting_confirm" && quote.quoteParams?.["kind"] === "order"
        ? { ...(quote.hasOptions === false ? {} : { editOptions: { label: "옵션 바꾸기" } }), ...(quote.hasOptions === undefined ? {} : { hasOptions: quote.hasOptions }) }
        : {}),
      consentToken: token,
      expiresAtMs,
    };
  }

  /**
   * 환불 기한이 지난 취소 시트 카드 (CancelLate 보드, DR-41): 제목 "지금 취소하면", 설명 글, 못 돌려받는 돈 줄, "그래도 취소", "그대로 둘래".
   * 못 돌려받는 돈은 견적의 금액(bigint 10진 문자열)에서 서버가 쓴다. 환불 방패 글과 용이 칩은 없다 (돌려받지 않고, 체인이 막는 일도 아니다).
   * 취소는 환불 있는 시트와 같은 길(확인 토큰, `cancel`)이고 토큰은 "환불 없음" 모양에 묶인다 (payloadHash의 `no-refund`).
   */
  private lateCancelCard(errand: ErrandRecord, quote: StoredQuote, token: string, expiresAtMs: number): ConfirmCard {
    const amount = formatWon(BigInt(quote.amountAokrw));
    return {
      errandId: errand.id,
      action: "cancel",
      variant: "pay",
      noRefund: true,
      title: "지금 취소하면",
      say: "취소 기한이 지나서 보증금 " + withParticle(amount, "은/는") + " 돌려받지 못해요.",
      lines: [{ label: "못 돌려받는 돈", value: amount }],
      notes: [],
      primary: { label: "그래도 취소", action: { do: "cancel" } },
      secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
      consentToken: token,
      expiresAtMs,
    };
  }

  private cancelCard(errand: ErrandRecord, quote: StoredQuote, token: string, expiresAtMs: number): ConfirmCard {
    const noun = CANCEL_NOUN[errand.kind] ?? "심부름";
    return {
      errandId: errand.id,
      action: "cancel",
      variant: "pay",
      title: withParticle(noun, "을/를") + " 취소할까요?",
      say: "정말 취소할까용?",
      lines: [
        { label: "돌려받는 돈", value: formatWon(BigInt(quote.amountAokrw)), tone: "strong" },
        { label: "돌아오는 곳", value: "내 지갑" },
        { label: "언제", value: "취소하면 바로" },
      ],
      // 환불은 ErrandRouter가 결제한 지갑으로만 돌려준다 (컨트랙트가 막는 것이라 방패)
      notes: [{ icon: "shield", text: "환불은 내 지갑으로만 와요. 마루 체인이 확인해요.", chain: true }],
      primary: { label: "취소하기", action: { do: "cancel" } },
      secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
      consentToken: token,
      expiresAtMs,
    };
  }

  private quoteOf(errand: ErrandRecord): StoredQuote {
    const parsed = StoredQuoteSchema.safeParse(errand.quote);
    if (!parsed.success) throw new AppError("INTERNAL", "심부름에 견적이 없다 (카드를 만들 수 없다)");
    return parsed.data;
  }
}
