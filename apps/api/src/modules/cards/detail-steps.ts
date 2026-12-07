import type { ErrandView } from "@yongi/shared";
import { formatKstDateTime, formatKstTime, formatWon } from "@yongi/shared";
import type { ErrandRecord, StoredQuote } from "./errand-record";
import { reservationVisitText } from "./reserve-cards";

/** 상세 화면 단계 글 재료: 심부름 사건 기록 (오래된 것부터). */
export type StepEvent = { type: string; substep: string | null; atMs: number };
type Step = NonNullable<ErrandView["detail"]>["steps"][number];

/** 단계 이름과 그 단계에 닿았다고 보는 세부 단계 (Detail 보드의 예약 단계 글, OrderLive 보드의 주문 줄 글). */
const STAGES: Partial<Record<ErrandRecord["kind"], ReadonlyArray<{ label: string; subs: readonly string[] }>>> = {
  order: [
    { label: "가게가 받음", subs: ["accepted"] },
    { label: "만드는 중", subs: ["cooking"] },
    { label: "배달 출발", subs: ["delivering"] },
    { label: "도착", subs: ["arrived"] },
  ],
  reservation: [
    { label: "가게가 확인함", subs: ["held", "confirmed_by_shop"] },
    { label: "방문", subs: ["upcoming", "visited"] },
  ],
};

/**
 * 상세 화면 `StepTimeline`의 단계 (사건을 사람 말로 바꾼 것, 서버 글). 보드가 있는 종류(주문, 예약)만 만들고
 * 나머지는 빈 목록이다 (시안 요청 대상). 시각은 그 단계에 닿은 사건의 시각이고, 방문 날짜처럼 사건에 없는 값은 쓰지 않는다.
 */
export function buildSteps(errand: ErrandRecord, quote: StoredQuote, events: readonly StepEvent[]): Step[] {
  const stages = STAGES[errand.kind];
  const consent = events.find((e) => e.type === "consent_used");
  if (stages === undefined || consent === undefined) return [];
  const steps: Step[] = [{ label: "쓸 돈 정함", at: formatKstTime(consent.atMs), state: "done" }];
  const paid = events.find((e) => e.type === "paid");
  const amount = formatWon(BigInt(quote.amountAokrw));
  const sent = errand.kind === "reservation" ? "보증금 " + amount + " 보냄" : amount + " 보냄";
  steps.push(paid === undefined ? { label: sent, state: "now" } : { label: sent, at: formatKstTime(paid.atMs), state: "done" });
  // 예약의 "방문" 줄 오른쪽 글은 사건 시각이 아니라 방문 날짜다 (Detail 보드 "12월 4일 저녁 7시", 아직 안 왔어도 보인다)
  const startAtMs = quote.quoteParams?.["startAtMs"];
  const visitAt = errand.kind === "reservation" && typeof startAtMs === "number" ? reservationVisitText(startAtMs) : undefined;
  // 환불된 심부름 (DetailRefund 보드, DR-49): 보냄 -> 취소함 -> 돌아옴. 가게 단계는 거치지 못해 빼고, 돌아온 줄이 지금 줄이다
  const refunded = events.find((e) => e.type === "refunded");
  if (paid !== undefined && refunded !== undefined) {
    const cancel = events.find((e) => e.type === "cancel_requested");
    const noun = errand.kind === "reservation" ? "예약" : errand.kind === "order" ? "주문" : errand.kind === "train" ? "예매" : "결제";
    const back = (errand.kind === "reservation" ? "보증금 " : "") + amount + " 돌아옴";
    return [
      { label: sent, at: formatKstTime(paid.atMs), state: "done" },
      ...(cancel === undefined ? [] : [{ label: noun + " 취소함", at: formatKstDateTime(cancel.atMs), state: "done" as const }]),
      { label: back, at: formatKstDateTime(refunded.atMs), state: "now" },
    ];
  }
  if (paid === undefined) return [...steps, ...stages.map((s): Step => ({ label: s.label, ...(s.label === "방문" && visitAt !== undefined ? { at: visitAt } : {}), state: "todo" }))];

  const reachedAt = (subs: readonly string[]): number | null => events.find((e) => e.substep !== null && subs.includes(e.substep))?.atMs ?? null;
  const times = stages.map((s) => reachedAt(s.subs));
  const last = times.reduce<number>((acc, t, i) => (t === null ? acc : i), -1);
  const finished = errand.status === "done" || errand.status === "cancelled";
  const current = finished ? stages.length : Math.max(last, 0);
  stages.forEach((s, i) => {
    const at = times[i];
    if (s.label === "방문" && visitAt !== undefined) {
      steps.push({ label: s.label, at: visitAt, state: i < current ? "done" : i === current ? "now" : "todo" });
      return;
    }
    const state: Step["state"] = i < current ? "done" : i === current ? "now" : "todo";
    steps.push({ label: s.label, ...(at === null || at === undefined || state === "todo" ? {} : { at: formatKstTime(at) }), state });
  });
  return steps;
}
