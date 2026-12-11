import type { ConfirmCard, LiveCardView, PeerLine, PhotoRef, Species } from "@yongi/shared";
import { formatKstDay, formatKstDayTime, formatKstTime, formatWon, kstDayStartMs, withParticle } from "@yongi/shared";
import type { MarketFold } from "@yongi/shared";
import type { ErrandRecord } from "./errand-record";

/**
 * 중고 카드 글 (시안 보드: SellDraft, WantDraft, PeerTalk, DealSeller, DealBuyer. docs/wiki/design/screens/market/). 글과 버튼은 이 한 곳에서만 만든다.
 * 한계 가격 줄(최저가, 최고가)은 본인 카드에만 있고 상대 카드에는 값이 없다 (privacy.md).
 */
/** 저장된 만나는 시간들(ISO, `+09:00`)을 카드 줄 글로: "12월 10일(목) 오후 8:00, ..." 읽지 못한 값은 그대로 둔다. */
export function slotsLabelOf(slots: readonly string[]): string {
  return slots.map((slot) => {
    const ms = Date.parse(slot);
    return Number.isNaN(ms) ? slot : formatMeetLabel(ms);
  }).join(", ");
}

/**
 * 중고 만남 카드의 "언제" 값 (DR-94): 화면 글이라 짧은 꼴 "12월 4일(목) 오후 7:00" (KST). 용이가 하는 말(말풍선, say)의 긴 꼴 "12월 4일 목요일 저녁 7시"와 다르다.
 * 날짜 꼴은 shared `formatKstDayTime` 하나다.
 */
export function formatMeetLabel(ms: number): string {
  return formatKstDayTime(ms);
}

/**
 * 대화 속 접힌 줄 글 (DR-98, 2026-12-09e DECISIONS 1절 3번과 5번). 글은 서버가 쓰고 금액과 날짜는 사실 그대로다 (aokrw는 formatWon으로만 원 글로).
 * 한계 가격(최저가, 최고가)은 이 글들에 들어오지 않는다: 들어오는 값은 공개 가격과 성사 뒤 맞춘 가격뿐이다.
 */
export const FOLD_TEXT = {
  /** 확인 카드가 그 물건의 마지막 사건인데 더는 눌리지 않을 때 (카드 자체의 fold) */
  staleDraft: "지난 초안",
  staleConfirm: "지난 확인",
  /** 구함이 걸려 있다 (점) */
  wanting: "찾는 중",
  sellerDeclined: "안 팔기로 했어요",
  buyerDeclined: "안 사기로 했어요",
  checking: "확인 중",
  refunded: "환불됐어요",
  /** 판매자가 못 만났다며 거래를 접었거나 새 날이 48시간 안에 안 잡혀 접혔다 (Y-40, 2026-12-11b DECISIONS 6절 DR-108): 판매자 줄 */
  cancelledBySeller: "거래를 접었어요 · 돌려줬어요",
  handedSeller: "건넸어요 · 3일 뒤 들어와요",
  /** 성사 확인 카드(판매자 확인, 구매자 결제)가 눌리지 않게 됐을 때 */
  staleDealConfirm: "지난 확인",
  /** 매물, 구함을 내렸을 때 (DR-103) */
  listingWithdrawn: "내렸어요",
  wantWithdrawn: "그만 찾기로 했어요",
  /** 정산이 끝났는데 3일 안에 별점을 안 매겼을 때 줄 끝에 붙는다 */
  rateTail: "별점 남기기",
} as const;

const dot = " · ";
export const foldListed = (priceShownAokrw: bigint): MarketFold => ({ status: "올렸어요" + dot + formatWon(priceShownAokrw) });
export const foldSellerAgreed = (meetAtMs: number): MarketFold => ({ status: "팔기로 했어요" + dot + formatMeetLabel(meetAtMs), deal: true });
/** 돈 맡겼어요 · 12월 11일(목) 합정역: 날짜까지만 (시각은 확인 카드가 이미 보였다) */
export const foldFunded = (meetAtMs: number, place: string): MarketFold => ({ status: "돈 맡겼어요" + dot + formatKstDay(meetAtMs) + (place.trim() === "" ? "" : " " + place.trim()), deal: true });
/** 사는 쪽이 "이걸로 살래"를 누른 뒤 (DR-103): "사기로 했어요 · 12월 11일(목) 오후 7:00" */
export const foldBuyerAgreed = (meetAtMs: number): MarketFold => ({ status: "사기로 했어요" + dot + formatMeetLabel(meetAtMs), deal: true });
export const foldTalking = (peerName: string): MarketFold => ({ status: withParticle(peerName, "과/와") + " 이야기 중" });
/** 판매자가 못 만났어 > 다시 잡기를 누르고 새 날을 기다리는 줄 (DR-108): "새 날 맞추는 중 · {상대}" (양쪽, 상대는 각자의 상대 용이) */
export const foldNewDate = (peerName: string): MarketFold => ({ status: "새 날 맞추는 중" + dot + peerName, deal: true });
/** 못 만났어로 접힌 거래의 구매자 줄 (DR-108): "환불됐어요 · {금액}" */
export const foldRefundedAmount = (amountAokrw: bigint): MarketFold => ({ status: FOLD_TEXT.refunded + dot + formatWon(amountAokrw), deal: true });
/** 내리기로 접힌 이야기의 상대 줄 (DR-112): "{상대}와 이야기 끝 · 매물이 내려갔어요" (구하기 "· 구하기를 그만뒀어요") */
const TALK_ENDED_TAIL = { agreed: dot + "거래로 넘어갔어요", mismatch: dot + "안 맞았어요", closed: "", listingWithdrawn: dot + "매물이 내려갔어요", wantWithdrawn: dot + "구하기를 그만뒀어요" } as const;
export const foldTalkEnded = (peerName: string, reason: keyof typeof TALK_ENDED_TAIL): MarketFold => ({ status: withParticle(peerName, "과/와") + " 이야기 끝" + TALK_ENDED_TAIL[reason] });
export const foldDone = (side: "seller" | "buyer", priceAokrw: bigint, options: { unrated?: boolean } = {}): MarketFold => ({
  status: (side === "seller" ? "팔았어요" : "샀어요") + dot + formatWon(priceAokrw) + (options.unrated === true ? dot + FOLD_TEXT.rateTail : ""),
  tone: "good",
  deal: true,
});
/** 거래가 살아 있는 단계의 줄 글 (건넸어요, 확인 중, 환불됐어요) */
export const foldDeal = (status: string): MarketFold => ({ status, deal: true });

export type PeerSummary = { yongiName: string; deals: number; stars: number | null; verified: boolean };

/** "별용이, 거래 3번, 별점 4.7" 또는 "별용이, 첫 거래". */
export function peerSummaryText(peer: PeerSummary): string {
  if (peer.deals === 0) return peer.yongiName + ", 첫 거래";
  const stars = peer.stars === null ? "" : ", 별점 " + peer.stars.toFixed(1);
  return peer.yongiName + ", 거래 " + String(peer.deals) + "번" + stars;
}

export type SellDraftData = { photos: PhotoRef[]; title: string; body: string; priceShownAokrw: bigint; floorAokrw: bigint; area: string; slotsLabel: string; fromChatPhotos?: number; /** 고쳐 다시 쓴 초안 (DR-101): 용이 말이 "고쳐서 다시 썼어용"으로 바뀐다 */ revised?: boolean };
export type WantDraftData = { summary: string; conditions: string[]; ceilingAokrw: bigint; area: string };

/** 매물 초안 용이 말 (DR-89, DR-101, 서버 고정 글): 고쳐 다시 쓴 경우, 사진 없음, 대화 사진에서, 사진을 올려 둔 경우. */
export function sellDraftSay(data: Pick<SellDraftData, "photos" | "fromChatPhotos" | "revised">): string {
  if (data.revised === true) return "고쳐서 다시 썼어용. 이대로 올릴까용?";
  if (data.photos.length === 0) return "글은 제가 썼어용. 사진만 넣어 주면 바로 올릴 수 있어용.";
  if ((data.fromChatPhotos ?? 0) > 0) return "보내 준 사진으로 글을 썼어용. 이대로 올릴까용?";
  return "사진 고마워용. 글은 제가 썼어용. 이대로 올릴까용?";
}

/** `listingId`는 물건 키 (DR-98): 이 초안이 그 물건의 마지막 사건인데 더는 눌리지 않으면 "지난 초안" 한 줄이 된다. */
export function buildSellDraftCard(errand: ErrandRecord, listingId: string, data: SellDraftData, token: string, expiresAtMs: number): ConfirmCard {
  return {
    errandId: errand.id,
    action: "peer",
    variant: "pay",
    say: sellDraftSay(data),
    lines: [
      { label: "보여 줄 가격", value: formatWon(data.priceShownAokrw), tone: "strong" },
      { label: "최저가", value: formatWon(data.floorAokrw) },
      { label: "만나는 곳", value: data.area },
      { label: "시간", value: data.slotsLabel },
    ],
    notes: [{ icon: "lock", text: "최저가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }],
    primary: { label: "올려 줘", action: { do: "confirm" } },
    secondary: { label: "고칠래", action: { do: "focus" } },
    market: { photos: data.photos, canAddPhoto: data.photos.length < 10, ...(data.fromChatPhotos !== undefined && data.fromChatPhotos > 0 ? { fromChatPhotos: data.fromChatPhotos } : {}), title: data.title, body: data.body },
    itemKey: listingId,
    fold: { status: FOLD_TEXT.staleDraft },
    consentToken: token,
    expiresAtMs,
  };
}

export function buildWantDraftCard(errand: ErrandRecord, wantId: string, data: WantDraftData, token: string, expiresAtMs: number): ConfirmCard {
  return {
    errandId: errand.id,
    action: "peer",
    variant: "pay",
    say: "이렇게 찾아볼게용. 걸어 둘까용?",
    lines: [
      { label: "찾는 것", value: data.summary, tone: "strong" },
      { label: "최고가", value: formatWon(data.ceilingAokrw), divider: true },
      { label: "만나는 곳", value: data.area },
    ],
    notes: [
      { icon: "info", text: "맞는 물건이 나오면 제가 먼저 물어보고 알려 드려용", chain: false },
      { icon: "lock", text: "최고가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false },
    ],
    primary: { label: "걸어 둬", action: { do: "confirm" } },
    secondary: { label: "고칠래", action: { do: "focus" } },
    market: { title: data.summary, conditions: data.conditions },
    itemKey: wantId,
    fold: { status: FOLD_TEXT.staleDraft },
    consentToken: token,
    expiresAtMs,
  };
}

export type DealSellerData = { /** 물건 키: 매물 id (DR-98) */ listingId: string; thumb?: PhotoRef; title: string; priceAokrw: bigint; place: string; meetAtMs: number; peer: PeerSummary };

/** 판매자 성사 확인 카드 (돈 없음, 서명 없음). 상대 한계 가격 줄이 없다. */
export function buildDealSellerCard(errand: ErrandRecord, data: DealSellerData, token: string, expiresAtMs: number): ConfirmCard {
  return {
    errandId: errand.id,
    action: "peer",
    variant: "pay",
    say: "살 사람 찾았어용! 이대로 팔까용?",
    offer: { title: data.title, sub: data.peer.yongiName + "와 이야기 끝", icon: "tag" },
    lines: [
      { label: "파는 가격", value: formatWon(data.priceAokrw), tone: "strong" },
      { label: "만나는 곳", value: data.place },
      { label: "언제", value: formatMeetLabel(data.meetAtMs) },
      { label: "사는 사람", value: peerSummaryText(data.peer) },
    ],
    notes: [{ icon: "shield", text: "돈은 건네고 3일이 지나면 들어와요", chain: true }],
    primary: { label: "이대로 팔래", action: { do: "confirm" } },
    secondary: { label: "안 팔래", action: { do: "decline" } },
    market: { ...(data.thumb === undefined ? {} : { thumb: data.thumb }), peerVerified: data.peer.verified },
    itemKey: data.listingId,
    fold: { status: FOLD_TEXT.staleConfirm, deal: true },
    consentToken: token,
    expiresAtMs,
  };
}

export type DealBuyerData = { /** 물건 키: 구함 id (DR-98) */ wantId: string; photos: PhotoRef[]; title: string; priceAokrw: bigint; place: string; meetAtMs: number; peer: PeerSummary };

/** 구매자 결제 카드의 중고 모양. 바탕 카드(확인 토큰, 금액 해시)는 보통 결제 카드에서 오고 글과 줄만 시안대로 바꾼다. */
export function overlayDealBuyerCard(base: ConfirmCard, data: DealBuyerData): ConfirmCard {
  const { offer: _offer, train: _train, ...rest } = base;
  return {
    ...rest,
    title: data.title,
    say: "찾았어용! 판매자 용이랑 이야기 끝냈어용. 이걸로 살까용?",
    lines: [
      { label: "사는 가격", value: formatWon(data.priceAokrw), tone: "strong" },
      { label: "만나는 곳", value: data.place },
      { label: "언제", value: formatMeetLabel(data.meetAtMs) },
      { label: "파는 사람", value: peerSummaryText(data.peer) },
    ],
    notes: [{ icon: "shield", text: "돈은 받고 3일 동안 마루 체인에 묶여 있어요", chain: true }],
    primary: { label: "이걸로 살래", action: base.primary?.action ?? { do: "confirm" } },
    secondary: { label: "안 살래", action: { do: "decline" } },
    market: { photos: data.photos, title: data.title, peerVerified: data.peer.verified },
    itemKey: data.wantId,
    fold: { status: FOLD_TEXT.staleConfirm, deal: true },
  };
}

export type PeerTalkData = { /** 같은 물건은 같은 그림 (DR-103): 그 매물의 사진 한 장 */ thumb?: PhotoRef; /** 물건 키: 판매 쪽 매물 id, 구매 쪽 구함 id (DR-98) */ itemKey: string; dealId: string; peerName: string; listingTitle: string; lines: PeerLine[]; statusLabel?: string; peerRef?: string; peerSpecies?: Species; /** 용이끼리 이야기 (앱의 "이야기 보기") */ threadId?: string };

/** 용이끼리 이야기 진행 카드: 같은 errandId면 앱이 그 자리에서 바꾼다. */
export function buildPeerTalkLive(errand: ErrandRecord, data: PeerTalkData): LiveCardView {
  return {
    errandId: errand.id,
    state: "waiting",
    icon: "tag",
    title: data.peerName + "와 이야기 중",
    sub: data.listingTitle,
    market: { dealId: data.dealId, ...(data.threadId === undefined ? {} : { threadId: data.threadId }), statusLabel: data.statusLabel ?? "진행 중", peerName: data.peerName, ...(data.peerSpecies === undefined ? {} : { peerSpecies: data.peerSpecies }), ...(data.peerRef === undefined ? {} : { peerRef: data.peerRef }), lines: data.lines },
    itemKey: data.itemKey,
    fold: foldTalking(data.peerName),
    ...(data.thumb === undefined ? {} : { thumb: data.thumb }),
  };
}

/** 끝난 이야기 접힌 카드의 이유 글 (DR-95, 서버 고정 글) */
export const PEER_ENDED_TEXT = {
  agreed: "가격이 맞아 거래 카드로 넘어갔어요",
  mismatch: "가격이 안 맞아 이야기를 마쳤어요",
  closed: "이야기가 끝났어요",
} as const;

export type PeerEndedData = { thumb?: PhotoRef; /** 접힌 줄 글의 끝만 이 이유로 쓴다 (카드의 ended 이유와 따로: 상대가 거래를 놓쳤을 때 "안 맞았어요") */ foldReason?: keyof typeof TALK_ENDED_TAIL; itemKey: string; dealId: string; peerName: string; listingTitle: string; reason: keyof typeof PEER_ENDED_TEXT; peerSpecies?: Species; threadId?: string };

/**
 * 끝난 이야기 접힌 진행 카드 (DR-95): 거래 카드가 이어받거나(agreed) 이야기가 접혔을(mismatch, closed) 때 같은 errandId로 보낸다.
 * 앱이 그 자리에서 바꿔 점과 마지막 말을 지우고 "끝남", 한 줄 이유, "이야기 보기"만 남긴다. 줄(lines)은 싣지 않는다.
 */
export function buildPeerEndedLive(errand: ErrandRecord, data: PeerEndedData): LiveCardView {
  return {
    errandId: errand.id,
    state: "done",
    icon: "tag",
    title: data.peerName + "와 이야기 끝",
    sub: data.listingTitle,
    doneText: "끝남",
    market: { dealId: data.dealId, ...(data.threadId === undefined ? {} : { threadId: data.threadId }), statusLabel: "끝남", peerName: data.peerName, ...(data.peerSpecies === undefined ? {} : { peerSpecies: data.peerSpecies }), ended: { reason: data.reason, text: PEER_ENDED_TEXT[data.reason] } },
    itemKey: data.itemKey,
    fold: foldTalkEnded(data.peerName, data.foldReason ?? data.reason),
    ...(data.thumb === undefined ? {} : { thumb: data.thumb }),
  };
}

export type DealDoneData = { /** 내가 이미 준 별점 (DR-103): 있으면 카드는 크게 남지 않는다 */ myRating?: number; /** 물건 키 (DR-98) */ itemKey: string; side: "seller" | "buyer"; dealId: string; title: string; priceAokrw: bigint; peerName: string; receiptUrl?: string };

/**
 * 정산 끝 카드 (시안 보드 DealDone, 토큰 없음, 돈이 이미 움직인 뒤). 별점 물음은 서버가 조사까지 맞춰 쓰고 (별용이와, 꽃용이와, 달과),
 * 카드에 dealId를 실어 구매자 쪽에서도 어느 거래의 별점인지 알게 한다 (Y-25). 구매자 쪽 말은 시안에 없어 고른 값이다 (보고 대상).
 */
export function buildDealDoneCard(errand: ErrandRecord, data: DealDoneData): ConfirmCard {
  const seller = data.side === "seller";
  return {
    errandId: errand.id,
    action: "none",
    variant: "result",
    say: seller ? formatWon(data.priceAokrw) + " 들어왔어용!" : "거래가 끝났어용!",
    lines: [
      { label: seller ? "판 물건" : "산 물건", value: data.title },
      { label: seller ? "받은 돈" : "낸 돈", value: formatWon(data.priceAokrw), tone: "strong" },
      { label: seller ? "산 사람" : "판 사람", value: data.peerName },
    ],
    notes: [{ icon: "info", text: "별점은 상대 용이의 평판에 남아요", chain: false }],
    title: data.title,
    itemKey: data.itemKey,
    fold: foldDone(data.side, data.priceAokrw),
    market: {
      dealId: data.dealId,
      ...(data.receiptUrl === undefined ? {} : { receiptUrl: data.receiptUrl }),
      rateFor: rateQuestion(data.peerName),
      ...(data.myRating === undefined ? {} : { myRating: data.myRating }),
    },
  };
}

export type MarketFoldLiveData = { thumb?: PhotoRef; itemKey: string; title: string; fold: MarketFold; /** 진행 중 줄이면 점 (찾는 중) */ live?: boolean };

/**
 * 접힌 줄만 싣는 진행 카드 (DR-98): 물건의 상태가 바뀌는 순간(올렸어요, 팔기로 했어요, 돈 맡겼어요 ...)에 보낸다.
 * 앱은 같은 `itemKey`의 옛 줄을 빼고 이 줄을 맨 아래에 그린다. `state`는 점(waiting)과 점 없음(done)만 가른다.
 * 누르면 이 심부름(`errandId`)의 상세로 간다. 용이끼리 이야기로 가는 줄은 이야기 카드(buildPeerTalkLive, buildPeerEndedLive)가 맡는다.
 */
export function buildMarketFoldLive(errand: ErrandRecord, data: MarketFoldLiveData): LiveCardView {
  return { errandId: errand.id, state: data.live === true ? "waiting" : "done", icon: "tag", title: data.title, itemKey: data.itemKey, fold: data.fold, ...(data.thumb === undefined ? {} : { thumb: data.thumb }) };
}

/** 별점 물음 글 ("별용이와 거래는 어땠어요?"): 정산 끝 카드와 내 중고 거래 상세가 같은 글을 쓴다 */
export const rateQuestion = (peerName: string): string => withParticle(peerName, "과/와") + " 거래는 어땠어요?";

export type DealDayData = {
  side: "seller" | "buyer";
  /** 물건 키 (DR-98) */
  itemKey: string;
  dealId: string;
  title: string;
  priceAokrw: bigint;
  place: string;
  meetAtMs: number;
  nowMs: number;
  thumb?: PhotoRef;
  /** 사는 쪽: 판매자가 건넸다 (받았어, 못 받았어 버튼이 열린다) */
  handed?: boolean;
  /** 사는 쪽: 판매자 용이 이름. 건네기 전에 받았어를 눌렀을 때 버튼 아래 "{상대}가 아직 건넸어를 누르지 않았어요" 줄에 쓴다 (DR-106) */
  peerName?: string;
  /** 판매자: "못 만났어" 글자 버튼을 싣는다 (Y-40, DR-107). 배포된 에스크로가 다시 잡기와 거래 접기를 알 때만 (옛 컨트랙트면 누를 수 없는 버튼을 만들지 않는다) */
  notMet?: boolean;
};

/**
 * 거래 날 큰 카드 (DR-103, 보드 DevAnswers1209f "거래 날 큰 카드: 판매자", DealHandoff): 만나는 날 0시부터 눌릴 때까지 크게 둔다 (`big`).
 * 판매자: 머리 "오늘 {시각}, {곳}", 단계 "돈 맡겨 둠 (마루 체인)" 끝, "만나서 건네면 눌러 주세요" 지금, 버튼 "건넸어", 맨 아래 방패 줄.
 * 판매자 버튼: "건넸어"와 글자 버튼 "못 만났어"(Y-40, DR-107, `open` market/not-met/[id]: 앱이 다시 잡기, 거래 접기 시트를 연다). 이 카드는 funded일 때만 판매자에게 가므로 못 만났어가 받아지는 상태와 같다.
 * 사는 쪽: 만나는 날 0시부터 "받았어", "못 받았어" 버튼 둘. 서버가 건넨 뒤에야 받았어를 받고, 건네기 전 못 받았어는 표시만 해 두었다가 건넨 직후 이의로 잇는다 (escrow.md).
 * 이 카드의 버튼은 서버의 거래 동작(handed, received, not_received)을 부르는 값일 뿐이고 돈을 직접 옮기지 않는다 (체인 호출은 서버가 상태를 보고 한다).
 */
export function buildDealDayLive(errand: ErrandRecord, data: DealDayData): LiveCardView {
  const today = kstDayStartMs(data.meetAtMs) === kstDayStartMs(data.nowMs);
  const head = (today ? "오늘" : formatKstDay(data.meetAtMs)) + " " + formatKstTime(data.meetAtMs) + (data.place.trim() === "" ? "" : ", " + data.place.trim());
  const seller = data.side === "seller";
  const paid = { state: "pass" as const, text: "돈 맡겨 둠 (마루 체인)" };
  // 사는 쪽은 만나는 날 0시부터 "받았어", "못 받았어" 두 버튼이 다 있다 (DealHandoff 보드, DR-103). 판매자가 건넨 뒤에는 "판매자가 건넸어요" 줄이 더 붙는다
  const checks = seller
    ? [paid, { state: "wait" as const, text: "만나서 건네면 눌러 주세요" }]
    : data.handed === true
      ? [paid, { state: "pass" as const, text: "판매자가 건넸어요" }, { state: "wait" as const, text: "받으면 알려 주세요" }]
      : [paid, { state: "wait" as const, text: "받으면 알려 주세요" }];
  const actions = seller
    ? [
        { label: "건넸어", action: { do: "market" as const, op: "handed" as const, dealId: data.dealId } },
        // 시트를 여는 버튼일 뿐 서버를 부르지 않는다. 돈은 시트에서 사람이 고른 뒤 서버가 not-met 경로로만 움직인다 (구매자 쪽으로만)
        ...(data.notMet === true ? [{ label: "못 만났어", action: { do: "open" as const, to: "market/not-met/[id]" as const, id: data.dealId } }] : []),
      ]
    : [
        { label: "받았어", action: { do: "market" as const, op: "received" as const, dealId: data.dealId } },
        { label: "못 받았어", action: { do: "market" as const, op: "not_received" as const, dealId: data.dealId } },
      ];
  return {
    errandId: errand.id,
    state: "waiting",
    icon: "tag",
    title: head,
    sub: data.title + ", " + formatWon(data.priceAokrw),
    market: { dealId: data.dealId, statusLabel: seller && today ? "오늘" : "진행 중", ...(!seller && data.peerName !== undefined ? { peerName: data.peerName } : {}) },
    checks,
    actions,
    ...(seller ? { foot: "건네고 3일이 지나면 돈이 들어와요" } : {}),
    itemKey: data.itemKey,
    // 큰 카드가 줄로 접힐 때의 글 (같은 물건의 다음 사건이 오기 전까지만 쓰이는 값)
    fold: foldDeal("돈 맡겼어요" + dot + formatKstDay(data.meetAtMs) + (data.place.trim() === "" ? "" : " " + data.place.trim())),
    big: true,
    ...(data.thumb === undefined ? {} : { thumb: data.thumb }),
  };
}

export type TakedownData = {
  side: "seller" | "buyer";
  /** 물건 키이자 내릴 것: 매물 id 또는 구하기 id */
  listingId?: string;
  wantId?: string;
  title: string;
  thumb?: PhotoRef;
  /** "올린 지 N일" */
  days: number;
  /** 매물 공개 가격 또는 내 구하기 최고가 (내 카드라 본인 값만) */
  priceAokrw: bigint;
  /** 흥정 중인 상대 용이 이름 (흥정 중일 때만) */
  hagglingWith?: string;
};

/**
 * 내리기 확인 카드 (DR-112, MarketWithdrawStates 3번 타일). 돈이 움직이지 않는 카드라 확인 토큰이 없다: "내려 줘"는 앱이 사용자 세션으로
 * 내리기 API를 바로 부른다 (매물 관리 화면의 내리기와 같은 길). 이 카드를 띄우는 모델 도구는 아무것도 내리지 않는다.
 * 흰 판: 사진 44 + 제목 + "올린 지 N일 · {가격}", 흥정 중이면 판 안 info 줄 "{상대}와 흥정 중이에요. 내리면 흥정도 접혀요."
 * 구하기 쪽 말("{물건} 구하기를 그만둘까용?")은 보드에 없어 판매 쪽 말투로 지었다 (보고 대상).
 */
export function buildTakedownCard(errand: ErrandRecord, data: TakedownData): ConfirmCard {
  const seller = data.side === "seller";
  const price = seller ? formatWon(data.priceAokrw) : formatWon(data.priceAokrw) + "까지";
  return {
    errandId: errand.id,
    action: "none",
    variant: "result",
    say: seller ? withParticle(data.title, "을/를") + " 내릴까용?" : data.title + " 구하기를 그만둘까용?",
    offer: { title: data.title, sub: "올린 지 " + String(data.days) + "일" + dot + price, icon: seller ? "tag" : "search" },
    lines: [],
    notes: data.hagglingWith === undefined ? [] : [{ icon: "info", text: withParticle(data.hagglingWith, "과/와") + " 흥정 중이에요. 내리면 흥정도 접혀요.", chain: false }],
    primary: { label: "내려 줘", action: seller ? { do: "market", op: "withdraw", listingId: data.listingId } : { do: "market", op: "withdraw", wantId: data.wantId } },
    secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
    market: { ...(data.thumb === undefined ? {} : { thumb: data.thumb }), noteInside: true },
    itemKey: (seller ? data.listingId : data.wantId) ?? errand.id,
    fold: { status: seller ? FOLD_TEXT.listingWithdrawn : FOLD_TEXT.wantWithdrawn },
  };
}
