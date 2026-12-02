import type { ErrandEvent, ErrandEventType, ErrandKind, ErrandStatus } from "@yongi/shared";

/**
 * 이동표 (product/errands/_index.md "사건과 이동표"). 상태 이동은 errands.applyEvent 하나로만, 이 표대로만 한다.
 * 표에 없는 (사건, 지금 상태) 짝은 예외다.
 */
export type TransitionContext = { kind: ErrandKind; substep: string | null; event: ErrandEvent };
type FullContext = TransitionContext & { from: ErrandStatus };

export type TransitionRule = {
  from: readonly ErrandStatus[];
  /** 지금 상태 말고 조건이 더 있는 줄 (같은 상태라도 조건이 안 맞으면 표에 없는 짝이다). */
  when?: (ctx: FullContext) => boolean;
  /** 다음 상태. 함수면 종류, 사건에 따라 갈린다. */
  to: ErrandStatus | ((ctx: FullContext) => ErrandStatus);
  /** 다음 세부 단계. 정하지 않으면 사건이 준 값, 그것도 없으면 비운다 (`progressed`는 상태 그대로, 세부 단계만 바뀜). */
  substep?: (ctx: TransitionContext) => string | null | undefined;
};

const MARKET_KINDS: readonly ErrandKind[] = ["sell", "buy"];
/** 돈이 나가는 종류 (결제 심부름). 실패한 카드를 다시 누르는 길(failed -> running)은 결제만이다. */
const PAYMENT_KINDS: readonly ErrandKind[] = ["order", "reservation", "subscription_charge", "train", "buy"];
const CALL_KINDS: readonly ErrandKind[] = ["call_shop", "call_refund"];
const isMarket = ({ kind }: { kind: ErrandKind }): boolean => MARKET_KINDS.includes(kind);
const isCall = ({ kind }: { kind: ErrandKind }): boolean => CALL_KINDS.includes(kind);
const marketBase = (kind: ErrandKind): string => (kind === "sell" ? "listed" : "wanting");

const CALL_SCHEDULED = "call_scheduled";

export const TRANSITIONS: Readonly<Record<ErrandEventType, TransitionRule | null>> = {
  // 심부름 행을 만들 때만 (create). 이미 있는 심부름에는 없다.
  created: null,
  planning_started: { from: ["draft"], to: "planning" },
  info_asked: { from: ["draft", "planning"], to: "needs_info" },
  info_answered: { from: ["needs_info"], to: "planning" },
  card_issued: {
    from: ["draft", "planning", "awaiting_confirm", "blocked", "failed", "waiting_external"],
    // waiting_external에서는 중고 성사 카드(세부 단계 matched)만
    when: (c) => c.from !== "waiting_external" || (isMarket(c) && c.substep === "matched"),
    to: "awaiting_confirm",
  },
  consent_used: {
    from: ["awaiting_confirm", "failed"],
    // failed에서 같은 카드를 다시 누르는 길은 결제만 (전화는 실패하면 새 심부름)
    when: (c) => c.from === "awaiting_confirm" || PAYMENT_KINDS.includes(c.kind),
    to: "running",
  },
  call_scheduled: { from: ["awaiting_confirm"], when: isCall, to: "waiting_external", substep: () => CALL_SCHEDULED },
  call_started: { from: ["waiting_external"], when: (c) => isCall(c) && c.substep === CALL_SCHEDULED, to: "running" },
  blocked: {
    from: ["awaiting_confirm", "running", "waiting_external"],
    when: ({ from, substep }) => from !== "waiting_external" || substep === CALL_SCHEDULED,
    to: "blocked",
  },
  failed: { from: ["planning", "running"], to: "failed" },
  // 취소를 요청한 뒤에는 늦게 온 진행(접수 결과, 진행 확인)이 `cancel_requested`를 덮어쓰지 못한다
  progressed: { from: ["running", "waiting_external"], to: ({ from }) => from, substep: ({ event, substep }) => (substep === "cancel_requested" ? "cancel_requested" : (event.substep ?? null)) },
  paid: { from: ["running", "failed"], to: ({ kind }) => (kind === "subscription_charge" ? "done" : "waiting_external") },
  call_ended: {
    from: ["running"],
    when: isCall,
    // 고객센터 전화에서 접수 결과를 받았으면 환불을 기다린다 (refund_pending)
    to: ({ kind, event }) => (kind === "call_refund" && event.substep === "refund_pending" ? "waiting_external" : "done"),
    substep: ({ event }) => event.substep ?? null,
  },
  // 구독 시작 카드(결제 아님)는 한도 서명이 체인에서 확인되면 `running`에서 바로 끝난다 (payload.subscriptionStart)
  external_done: { from: ["waiting_external", "running"], when: (c) => c.from === "waiting_external" || (c.kind === "subscription_charge" && c.event.payload?.["subscriptionStart"] === true), to: "done" },
  market_opened: { from: ["awaiting_confirm"], when: isMarket, to: "waiting_external", substep: ({ kind }) => marketBase(kind) },
  market_agreed: { from: ["awaiting_confirm"], when: isMarket, to: "waiting_external", substep: () => "deal_pending_pay" },
  market_reopened: { from: ["awaiting_confirm", "waiting_external"], when: isMarket, to: "waiting_external", substep: ({ kind }) => marketBase(kind) },
  market_closed: { from: ["awaiting_confirm", "waiting_external"], when: isMarket, to: "cancelled" },
  declined: { from: ["draft", "needs_info", "planning", "awaiting_confirm", "blocked", "failed"], to: "cancelled" },
  cancel_requested: {
    from: ["waiting_external"],
    // 환불할 결제가 없거나 기한이 지나 환불이 없으면 바로 cancelled (payload.refundable === false)
    to: ({ event }) => (event.payload?.["refundable"] === false ? "cancelled" : "waiting_external"),
    substep: ({ event }) => (event.payload?.["refundable"] === false ? null : "cancel_requested"),
  },
  refunded: { from: ["waiting_external"], to: "cancelled" },
};

/** 체인 사건(paid, refunded)이 표에 없는 상태에 오면 버리지 않고 기록한다 (체인이 원본이다). */
export const CHAIN_EVENT_TYPES: readonly ErrandEventType[] = ["paid", "refunded"];

export type Resolved = { to: ErrandStatus; substep: string | null };

/** 이동표에서 다음 상태를 정한다. 표에 없으면 null. */
export function resolveTransition(from: ErrandStatus, ctx: TransitionContext): Resolved | null {
  const rule = TRANSITIONS[ctx.event.type];
  if (rule === null || !rule.from.includes(from)) return null;
  if (rule.when !== undefined && !rule.when({ ...ctx, from })) return null;
  const to = typeof rule.to === "function" ? rule.to({ ...ctx, from }) : rule.to;
  const substepValue = rule.substep === undefined ? (ctx.event.substep ?? null) : rule.substep(ctx);
  return { to, substep: substepValue ?? null };
}
