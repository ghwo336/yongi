import { z } from "zod";

/** 심부름 상태 (docs/wiki/product/errands/_index.md 1절). 이 열거형이 상태 이름의 유일한 정의다. */
export const ErrandStatus = z.enum([
  "draft",
  "needs_info",
  "planning",
  "awaiting_confirm",
  "running",
  "waiting_external",
  "done",
  "blocked",
  "failed",
  "cancelled",
]);
export type ErrandStatus = z.infer<typeof ErrandStatus>;

/** "돈은 아직 안 나갔어요" 판단 (UX waiting-and-failure). */
export const PRE_MONEY_STATUSES = ["draft", "needs_info", "planning", "awaiting_confirm"] as const;

/** sell, buy는 중고 (Y-17). 용이끼리 템플릿이 늘면 여기에 더한다. 앱은 모르는 종류도 ErrandView로 그린다 (Y-16 4, Y-18). */
export const ErrandKind = z.enum([
  "order",
  "reservation",
  "subscription_charge",
  "train",
  "call_shop",
  "call_refund",
  "sell",
  "buy",
]);
export type ErrandKind = z.infer<typeof ErrandKind>;

/** 사건 이름 (errand_events.type). 값과 이동표는 product/errands/_index.md "사건과 이동표". */
export const ErrandEventType = z.enum([
  "created",
  "planning_started",
  "info_asked",
  "info_answered",
  "card_issued",
  "consent_used",
  "call_scheduled",
  "call_started",
  "blocked",
  "failed",
  "progressed",
  "paid",
  "call_ended",
  "external_done",
  "market_opened",
  "market_agreed",
  "market_reopened",
  "market_closed",
  "declined",
  "cancel_requested",
  "refunded",
]);
export type ErrandEventType = z.infer<typeof ErrandEventType>;

/** 숲, 물, 꽃, 별 (Pick 보드). */
export const Species = z.enum(["forest", "water", "flower", "star"]);
export type Species = z.infer<typeof Species>;

/** = packages/connectors/<id> 폴더 이름. market은 중고 에스크로(연결 폴더 없음, ErrandRouter 서비스만). */
export const ServiceId = z.enum([
  "order-mock",
  "reservation-mock",
  "subscription-mock",
  "transport-timetable",
  "transport-mock",
  "google-calendar",
  "market",
]);
export type ServiceId = z.infer<typeof ServiceId>;

/** 관리자 목 스위치 경로의 serviceId: `-mock` 넷 중 하나 (api.md POST /admin/mocks/:serviceId). */
export const MockServiceId = z.enum([
  "order-mock",
  "reservation-mock",
  "subscription-mock",
  "transport-mock",
]);
export type MockServiceId = z.infer<typeof MockServiceId>;

/**
 * 통화 한 통의 단계. 가게: dialing, ringing, in_call, wrapping_up. 고객센터: dialing, ivr, on_hold, with_agent, (handoff), wrapping_up.
 * ended는 calls.status에만 있고 끝은 'ended' 사건으로 온다.
 */
export const CallStatus = z.enum([
  "dialing",
  "ringing",
  "in_call",
  "ivr",
  "on_hold",
  "with_agent",
  "handoff",
  "wrapping_up",
  "ended",
]);
export type CallStatus = z.infer<typeof CallStatus>;

export const CallEndReason = z.enum([
  "completed",
  "no_progress",
  "declined_ai",
  "no_answer",
  "ivr_stuck",
  "hold_timeout",
  "max_duration",
  "user_hangup",
  "handed_off",
  "handoff_no_answer",
  "error",
]);
export type CallEndReason = z.infer<typeof CallEndReason>;

/** 용이 깨우기 단계: 8004 register(), setMetadata(TransferLimit), ErrandRouter enroll(). */
export const WakeStepId = z.enum(["register", "transferLimit", "enroll"]);
export type WakeStepId = z.infer<typeof WakeStepId>;

export const DealStatus = z.enum([
  "proposed",
  "seller_agreed",
  "funded",
  "handed",
  "received",
  "disputed",
  "released",
  "refunded",
  "failed",
]);
export type DealStatus = z.infer<typeof DealStatus>;

/** 용이끼리 틀 (Y-18). 템플릿이 늘면 더한다 (2차 초안: meetup, split). */
export const PeerTemplateId = z.enum(["market"]);
export type PeerTemplateId = z.infer<typeof PeerTemplateId>;
export const PeerMoney = z.enum(["none", "direct", "escrow"]);
export type PeerMoney = z.infer<typeof PeerMoney>;
export const PeerThreadRefSchema = z.object({ template: PeerTemplateId, refId: z.string().min(1) });
export type PeerThreadRef = z.infer<typeof PeerThreadRefSchema>;
