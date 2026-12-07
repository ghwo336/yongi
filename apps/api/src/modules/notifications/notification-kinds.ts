import type { NotifySettings } from "@yongi/shared";

/** 푸시 종류 (app/notifications.md 표). */
export const NOTIFICATION_KINDS = [
  "confirm_needed",
  "errand_update",
  "call_connected",
  "call_handoff",
  "call_ask",
  "call_ended",
  "suggestion",
  "connection_expired",
  "refund_check",
  "limit_question",
  "subscription_reminder",
  "market_question",
  "market_match",
  "deal_confirm",
  "deal_failed",
  "deal_funded",
  "deal_meet_soon",
  "deal_handed",
  "deal_released",
  "deal_refunded",
  "deal_disputed",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** errand_update의 세부: 설정 스위치와 조용한 시간 예외가 갈린다. */
export type ErrandUpdateKind = "accepted" | "done" | "failed";

/** 조용한 시간에도 바로 보내는 종류 ("조용한 시간에도" 칸이 예). 못 감(errand_update failed)도 바로 보낸다. */
const IMMEDIATE_KINDS: ReadonlySet<NotificationKind> = new Set([
  "call_connected",
  "call_handoff",
  "call_ask",
  "call_ended",
  "limit_question",
  "deal_meet_soon",
  "deal_handed",
]);

export function sendsInQuietHours(kind: NotificationKind, errandUpdate?: ErrandUpdateKind): boolean {
  return IMMEDIATE_KINDS.has(kind) || (kind === "errand_update" && errandUpdate === "failed");
}

/** 설정 스위치 이름. 스위치가 없는 종류는 끌 수 없다 (한도 질문 알림 포함). */
export function settingFor(kind: NotificationKind, errandUpdate?: ErrandUpdateKind): keyof Omit<NotifySettings, "quietHours"> | null {
  if (kind === "subscription_reminder") return "subscriptionReminder";
  if (kind === "errand_update") {
    if (errandUpdate === "accepted") return "storeAccepted";
    if (errandUpdate === "done") return "done";
    if (errandUpdate === "failed") return "failed";
  }
  return null;
}
