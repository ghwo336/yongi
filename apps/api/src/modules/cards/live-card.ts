import type { ChatEvent, ConfirmCard, LiveCardView } from "@yongi/shared";
import { formatKstDayTime, formatWon, formatWonShort, withParticle } from "@yongi/shared";
import { KIND_ICON } from "./errand-record";
import { reservationWhenText } from "./reserve-cards";
import type { ErrandRecord, StoredQuote } from "./errand-record";

/**
 * 진행 카드, 결과 말풍선, 평가 말풍선 글 (OrderLive, OrderDone, Main 보드 글 그대로).
 * 보드가 있는 종류는 주문(order)과 예약(reservation)뿐이다. 다른 종류는 제목을 견적 제목 그대로 쓰고 줄은 만들지 않는다 (시안 요청 대상).
 */
export type LiveMode = "paying" | "waiting" | "done" | "checking" | "confirmed";

/** 하는 중 행과 진행 카드의 한 줄 (DR-33, DECISIONS.md): 서명 기다림, 확인하는 중(DR-43), 가는 중, 밖에서 기다림. */
export const LIVE_NOTES = { signing: "서명을 기다리고 있어요", checking: "결제 결과를 기다리고 있어요", going: "가는 중이에요", waiting: "도착해서 기다리고 있어요" } as const;

/** 주문 진행 줄 (OrderLive 보드). 세부 단계 -> 지금 기다리는 줄의 자리. 접수 전은 첫 줄. */
const ORDER_LINES = ["가게가 받음", "만드는 중", "배달 출발", "도착"] as const;
const ORDER_NOW: Record<string, number> = { accepted: 1, cooking: 1, delivering: 2, arrived: 3 };

/** 견적 제목에서 말머리 ("점심, 김밥 외 1개" -> "점심"). */
function head(title: string): string {
  return (title.split(",")[0] ?? title).trim();
}

function liveTitle(kind: ErrandRecord["kind"], quote: StoredQuote, mode: LiveMode): string {
  if (kind === "order") return mode === "done" ? head(quote.title) + " 도착" : head(quote.title) + " 들고 오는 중";
  if (kind === "reservation" && mode !== "done") return "보증금 들고 가는 중";
  return quote.title;
}

/**
 * 가게 이름 ("강남 화로"). 서명 창의 받는 곳 글("강남 화로 (예약 서비스)")에서 서비스 이름 꼬리를 뗀다. 가게 이름이 없으면 서비스 이름.
 * 예약 진행 카드의 부제는 가게 이름이다 (Main 보드: "강남 화로, 20,000원").
 */
export function shopNameOf(quote: StoredQuote): string {
  const label = quote.payeeLabel;
  if (label === undefined) return quote.serviceName;
  const tail = " (" + quote.serviceName + ")";
  const name = label.endsWith(tail) ? label.slice(0, -tail.length) : label;
  return name.trim() === "" ? quote.serviceName : name;
}

/**
 * 내역 행, 상세 제목 (Errands, Detail, Cancel 보드): 예약은 "강남 화로 예약", 구독 회차는 "아침 커피 구독". 연결이 준 견적 제목은 가게 이름만이거나 회차 이름("아메리카노 1회차")이다.
 * 그 밖의 종류는 견적 제목 그대로.
 */
export function listTitle(kind: ErrandRecord["kind"], quote: StoredQuote): string {
  if (kind === "reservation") return quote.title.endsWith("예약") ? quote.title : (quote.payeeLabel === undefined ? quote.title : shopNameOf(quote)) + " 예약";
  if (kind === "subscription_charge" && quote.subscription !== undefined) return quote.subscription.label + " 구독";
  return quote.title;
}

/** 지갑 최근 내역 제목 (Wallet 보드): 예약은 돈이 보증금이라 "강남 화로 보증금". 구독은 내역 제목과 같다. */
export function moneyTitle(kind: ErrandRecord["kind"], quote: StoredQuote): string {
  if (kind === "reservation") return (quote.payeeLabel === undefined ? quote.title.replace(/ 예약$/, "") : shopNameOf(quote)) + " 보증금";
  return listTitle(kind, quote);
}

/** 진행 카드에 더 쓰는 읽은 값. `perTxLimitAokrw`: 체인에서 읽은 한 번에 쓸 돈 (없으면 그 확인 줄을 만들지 않는다: 확인하지 않은 것을 확인했다고 하지 않는다). */
export type LiveExtras = { perTxLimitAokrw?: bigint };

export function buildLiveCard(errand: ErrandRecord, quote: StoredQuote, mode: LiveMode, substep: string | null, nowMs: number, extras: LiveExtras = {}): LiveCardView {
  const amount = formatWon(BigInt(quote.amountAokrw));
  const base: LiveCardView = {
    errandId: errand.id,
    state: mode,
    icon: KIND_ICON[errand.kind],
    title: liveTitle(errand.kind, quote, mode),
    sub: (errand.kind === "reservation" ? shopNameOf(quote) : quote.serviceName) + ", " + amount,
  };
  if (mode === "done") return { ...base, doneText: "다녀옴" };
  // 승인은 됐는데 체인이 아직 확인하지 않았다 (Checking 보드, DR-43): 꼬리표와 한 줄만, 다른 줄을 더하지 않는다
  if (mode === "checking") {
    return { errandId: errand.id, state: "checking", icon: base.icon, title: listTitle(errand.kind, quote), sub: errand.kind === "reservation" ? shopNameOf(quote) : quote.serviceName, tag: { label: "확인하는 중", tone: "muted" }, note: LIVE_NOTES.checking };
  }
  // 가게가 확인한 뒤 (StoreConfirmed 보드, DR-41): "예약 됨" 꼬리표, 보증금과 취소 기한 줄 (기한을 모르면 그 줄은 없다)
  if (mode === "confirmed") {
    const when = quote.quoteParams?.["startAtMs"];
    const party = quote.quoteParams?.["partySize"];
    const lines = [{ label: "보증금", value: amount, tone: "strong" as const }, ...(quote.refundDeadlineMs === undefined || quote.refundDeadlineMs <= 0 ? [] : [{ label: "취소 기한", value: formatKstDayTime(quote.refundDeadlineMs) + "까지", tone: "strong" as const }])];
    const sub = typeof when === "number" && typeof party === "number" ? reservationWhenText(when) + " · " + String(party) + "명" : undefined;
    return { errandId: errand.id, state: "confirmed", icon: base.icon, title: shopNameOf(quote), ...(sub === undefined ? {} : { sub }), tag: { label: "예약 됨", tone: "good" }, lines };
  }
  const live: LiveCardView = { ...base, startedAtMs: nowMs };
  if (mode === "waiting" && errand.kind === "order") {
    const now = substep === null ? 0 : (ORDER_NOW[substep] ?? 0);
    return { ...live, checks: ORDER_LINES.map((text, i) => ({ state: i < now ? ("pass" as const) : i === now ? ("wait" as const) : ("todo" as const), text })) };
  }
  if (errand.kind === "reservation") {
    // Main 보드: 내 지갑(권한 안), 마루 체인(한 번에 쓸 돈 안), 가게(자리 확인). 가운데 줄은 체인에서 읽은 한도가 있을 때만
    const wallet = { state: "pass" as const, text: "내 지갑: " + quote.serviceName + "에 준 권한 안이에요" };
    const chain = extras.perTxLimitAokrw === undefined || extras.perTxLimitAokrw === 0n ? [] : [{ state: "pass" as const, text: "마루 체인: 한 번에 쓸 돈 " + formatWonShort(extras.perTxLimitAokrw) + " 안이에요" }];
    return { ...live, checks: [wallet, ...chain, { state: "wait", text: "가게: 자리 확인하는 중" }] };
  }
  return live;
}

/** 다녀옴 말풍선 (OrderDone). 주문은 "도착했어용! 김밥 2줄, 어묵 받았어용." 다른 종류는 Main 보드의 "다녀왔어용". */
export function buildResult(errand: ErrandRecord, quote: StoredQuote, hasReceipt: boolean): Extract<ChatEvent, { type: "result" }> {
  const text = errand.kind === "order" ? "도착했어용! " + quote.lines.map((l) => l.label).join(", ") + " 받았어용." : "다녀왔어용.";
  return { type: "result", errandId: errand.id, text, receipt: hasReceipt };
}

/** 가게가 거절한 주문의 환불 뒤 말 (order.md 예외 표, 보드가 아니라 문서의 글). */
export const SHOP_REJECTED_TEXT = "가게가 못 받는대용. 돈은 돌려받았어용";
/** 가게가 예약을 확인했을 때의 용이 말 (StoreConfirmed 보드, DR-41): "강남 화로가 예약을 확인했어용. 보증금도 냈어용." */
export function storeConfirmedText(shopName: string): string {
  return withParticle(shopName, "이/가") + " 예약을 확인했어용. 보증금도 냈어용.";
}
/** 가게가 거절한 예약의 말 (reservation.md 예외 표). 환불을 요청한 때 한다: 문서의 글이 "돌려받는 중"이다. */
export const SHOP_REJECTED_RESERVATION_TEXT = "가게가 못 받는대용. 보증금은 돌려받는 중이에용";
/** 환불 영수증이 안 오는 채로 오래 지났을 때의 말 (DECISIONS.md DR-39: reservation.md 문장 대신). */
export const REFUND_LATE_TEXT = "환불이 조금 늦어지고 있어용. 확인되면 바로 알려줄게용.";

/** 푸시 알림 본문 글 틀 (push-more.md). 대화 말풍선에는 쓰지 않는다 (대화 보드에 이 글이 없다). */
export function refundedText(quote: StoredQuote, kind?: ErrandRecord["kind"]): string {
  // PushMore 보드: "강남 화로 보증금 20,000원이 지갑으로 돌아왔어용." (예약은 돌아온 것이 보증금이다)
  const what = kind === undefined ? quote.title : moneyTitle(kind, quote);
  return what + " " + withParticle(formatWon(BigInt(quote.amountAokrw)), "이/가") + " 지갑으로 돌아왔어용.";
}

/** 평가 말풍선 (OrderDone). 평가를 받는 심부름은 주문뿐이다. */
export function buildRating(errand: ErrandRecord): Extract<ChatEvent, { type: "rating" }> | null {
  if (errand.kind !== "order") return null;
  const option = (label: string, face: 1 | 2 | 3): ConfirmCard["primary"] => ({ label, action: { do: "rate", face } });
  return {
    type: "rating",
    errandId: errand.id,
    say: "어땠어용?",
    options: [option("좋아", 3), option("그저 그래", 2), option("별로", 1)].flatMap((o) => (o === undefined ? [] : [o])),
  };
}
