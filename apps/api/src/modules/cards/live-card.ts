import type { ChatEvent, ConfirmCard, LiveCardView } from "@yongi/shared";
import { formatWon, withParticle } from "@yongi/shared";
import { KIND_ICON } from "./errand-record";
import type { ErrandRecord, StoredQuote } from "./errand-record";

/**
 * 진행 카드, 결과 말풍선, 평가 말풍선 글 (OrderLive, OrderDone, Main 보드 글 그대로).
 * 보드가 있는 종류는 주문(order)과 예약(reservation)뿐이다. 다른 종류는 제목을 견적 제목 그대로 쓰고 줄은 만들지 않는다 (시안 요청 대상).
 */
export type LiveMode = "paying" | "waiting" | "done";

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

export function buildLiveCard(errand: ErrandRecord, quote: StoredQuote, mode: LiveMode, substep: string | null, nowMs: number): LiveCardView {
  const amount = formatWon(BigInt(quote.amountAokrw));
  const base: LiveCardView = {
    errandId: errand.id,
    state: mode,
    icon: KIND_ICON[errand.kind],
    title: liveTitle(errand.kind, quote, mode),
    sub: quote.serviceName + ", " + amount,
  };
  if (mode === "done") return { ...base, doneText: "다녀옴" };
  const live: LiveCardView = { ...base, startedAtMs: nowMs };
  if (mode === "waiting" && errand.kind === "order") {
    const now = substep === null ? 0 : (ORDER_NOW[substep] ?? 0);
    return { ...live, checks: ORDER_LINES.map((text, i) => ({ state: i < now ? ("pass" as const) : i === now ? ("wait" as const) : ("todo" as const), text })) };
  }
  if (mode === "waiting" && errand.kind === "reservation") {
    return { ...live, checks: [{ state: "pass", text: "내 지갑: " + quote.serviceName + "에 준 권한 안이에요" }, { state: "wait", text: "가게: 자리 확인하는 중" }] };
  }
  return live;
}

/** 다녀옴 말풍선 (OrderDone). 주문은 "도착했어용! 김밥 2줄, 어묵 받았어용." 다른 종류는 Main 보드의 "다녀왔어용". */
export function buildResult(errand: ErrandRecord, quote: StoredQuote, hasReceipt: boolean): Extract<ChatEvent, { type: "result" }> {
  const text = errand.kind === "order" ? "도착했어용! " + quote.lines.map((l) => l.label).join(", ") + " 받았어용." : "다녀왔어용.";
  return { type: "result", errandId: errand.id, text, receipt: hasReceipt };
}

/** 가게가 거절한 주문의 환불 뒤 말 (order.md 예외 표). */
export const SHOP_REJECTED_TEXT = "가게가 못 받는대용. 돈은 돌려받았어용";

/** 취소 환불이 지갑에 닿은 뒤 말 (push-more.md 본문 글 틀). */
export function refundedText(quote: StoredQuote): string {
  return quote.title + " " + withParticle(formatWon(BigInt(quote.amountAokrw)), "이/가") + " 지갑으로 돌아왔어용.";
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
