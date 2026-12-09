import type { ConfirmCard, LiveCardView, PeerLine, PhotoRef, Species } from "@yongi/shared";
import { formatWon, kstParts, withParticle } from "@yongi/shared";
import type { ErrandRecord } from "./errand-record";

/**
 * 중고 카드 글 (시안 보드: SellDraft, WantDraft, PeerTalk, DealSeller, DealBuyer. docs/wiki/design/screens/market/). 글과 버튼은 이 한 곳에서만 만든다.
 * 한계 가격 줄(최저가, 최고가)은 본인 카드에만 있고 상대 카드에는 값이 없다 (privacy.md).
 */
const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/** 저장된 만나는 시간들(ISO, `+09:00`)을 카드 줄 글로: "12월 10일 목요일 저녁 8시, ..." 읽지 못한 값은 그대로 둔다. */
export function slotsLabelOf(slots: readonly string[]): string {
  return slots.map((slot) => {
    const ms = Date.parse(slot);
    return Number.isNaN(ms) ? slot : formatMeetLabel(ms);
  }).join(", ");
}

/** "12월 4일 목요일 저녁 7시" (KST). 분이 있으면 "저녁 7시 30분". */
export function formatMeetLabel(ms: number): string {
  const p = kstParts(ms);
  const part = p.hour < 6 ? "새벽" : p.hour < 12 ? "오전" : p.hour < 18 ? "오후" : p.hour < 22 ? "저녁" : "밤";
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const minute = p.minute === 0 ? "" : " " + String(p.minute) + "분";
  return String(p.month) + "월 " + String(p.day) + "일 " + (WEEKDAYS[p.weekday] as string) + " " + part + " " + String(hour12) + "시" + minute;
}

export type PeerSummary = { yongiName: string; deals: number; stars: number | null; verified: boolean };

/** "별용이, 거래 3번, 별점 4.7" 또는 "별용이, 첫 거래". */
export function peerSummaryText(peer: PeerSummary): string {
  if (peer.deals === 0) return peer.yongiName + ", 첫 거래";
  const stars = peer.stars === null ? "" : ", 별점 " + peer.stars.toFixed(1);
  return peer.yongiName + ", 거래 " + String(peer.deals) + "번" + stars;
}

export type SellDraftData = { photos: PhotoRef[]; title: string; body: string; priceShownAokrw: bigint; floorAokrw: bigint; area: string; slotsLabel: string };
export type WantDraftData = { summary: string; conditions: string[]; ceilingAokrw: bigint; area: string };

export function buildSellDraftCard(errand: ErrandRecord, data: SellDraftData, token: string, expiresAtMs: number): ConfirmCard {
  return {
    errandId: errand.id,
    action: "peer",
    variant: "pay",
    say: "사진 고마워용. 글은 제가 썼어용. 이대로 올릴까용?",
    lines: [
      { label: "보여 줄 가격", value: formatWon(data.priceShownAokrw), tone: "strong" },
      { label: "최저가", value: formatWon(data.floorAokrw) },
      { label: "만나는 곳", value: data.area },
      { label: "시간", value: data.slotsLabel },
    ],
    notes: [{ icon: "lock", text: "최저가는 나만 봐요. 상대 용이에게는 안 보여요", chain: false }],
    primary: { label: "올려 줘", action: { do: "confirm" } },
    secondary: { label: "고칠래", action: { do: "focus" } },
    market: { photos: data.photos, canAddPhoto: data.photos.length < 10, title: data.title, body: data.body },
    consentToken: token,
    expiresAtMs,
  };
}

export function buildWantDraftCard(errand: ErrandRecord, data: WantDraftData, token: string, expiresAtMs: number): ConfirmCard {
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
    consentToken: token,
    expiresAtMs,
  };
}

export type DealSellerData = { thumb?: PhotoRef; title: string; priceAokrw: bigint; place: string; meetAtMs: number; peer: PeerSummary };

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
    consentToken: token,
    expiresAtMs,
  };
}

export type DealBuyerData = { photos: PhotoRef[]; title: string; priceAokrw: bigint; place: string; meetAtMs: number; peer: PeerSummary };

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
  };
}

export type PeerTalkData = { dealId: string; peerName: string; listingTitle: string; lines: PeerLine[]; statusLabel?: string; peerRef?: string; peerSpecies?: Species; /** 용이끼리 이야기 (앱의 "이야기 보기") */ threadId?: string };

/** 용이끼리 이야기 진행 카드: 같은 errandId면 앱이 그 자리에서 바꾼다. */
export function buildPeerTalkLive(errand: ErrandRecord, data: PeerTalkData): LiveCardView {
  return {
    errandId: errand.id,
    state: "waiting",
    icon: "tag",
    title: data.peerName + "와 이야기 중",
    sub: data.listingTitle,
    market: { dealId: data.dealId, ...(data.threadId === undefined ? {} : { threadId: data.threadId }), statusLabel: data.statusLabel ?? "진행 중", peerName: data.peerName, ...(data.peerSpecies === undefined ? {} : { peerSpecies: data.peerSpecies }), ...(data.peerRef === undefined ? {} : { peerRef: data.peerRef }), lines: data.lines },
  };
}

export type DealDoneData = { side: "seller" | "buyer"; dealId: string; title: string; priceAokrw: bigint; peerName: string; receiptUrl?: string };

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
    market: {
      dealId: data.dealId,
      ...(data.receiptUrl === undefined ? {} : { receiptUrl: data.receiptUrl }),
      rateFor: withParticle(data.peerName, "과/와") + " 거래는 어땠어요?",
    },
  };
}
