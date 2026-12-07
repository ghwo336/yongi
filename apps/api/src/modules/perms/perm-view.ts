import type { IconName, ServiceId, ServicePerm } from "@yongi/shared";
import { formatKstDate, formatWon, formatWonShort, kstWeekdayName } from "@yongi/shared";
import type { RouterServiceStatus } from "../chain/chain-reader";

/**
 * 내 권한에 나오는 서비스 (결제가 있는 목 서비스 넷). 이름과 아이콘은 보드의 글이다 ("예약 서비스", "주문 서비스").
 * 보드에 없는 이름(구독, 교통)은 같은 틀("{종류} 서비스")로 정한 값이다 (보고 대상). 서버 서비스 목록(connectors)은 perms가 읽지 않는다 (모듈 표).
 */
export const PERM_SERVICES: ReadonlyArray<{ id: ServiceId; name: string; icon: IconName }> = [
  { id: "order-mock", name: "주문 서비스", icon: "order" },
  { id: "reservation-mock", name: "예약 서비스", icon: "reserve" },
  { id: "subscription-mock", name: "구독 서비스", icon: "subscribe" },
  { id: "transport-mock", name: "교통 서비스", icon: "train" },
];

/** 끝나는 날이 없는 한도의 기간 글 (DR-39). */
export const UNTIL_ENDLESS = "계속";

export type PermStatus = Pick<RouterServiceStatus, "enabled" | "perTxCap" | "periodLimit" | "windowSec" | "expiresAtMs" | "used" | "resetAtMs">;

/** 한도를 정한 적이 있는 서비스 (체인 periodLimit이 0이면 아직 안 켠 서비스, errand-router.md "0 값"). */
export const isConfigured = (s: PermStatus): boolean => s.periodLimit > 0n;
export const isEnded = (s: PermStatus, nowMs: number): boolean => s.expiresAtMs > 0 && s.expiresAtMs <= nowMs;

function ratio(used: bigint, limit: bigint): number {
  if (limit === 0n) return 0;
  const r = Number((used * 1000n) / limit) / 1000;
  return Math.min(1, Math.max(0, r));
}

/**
 * 한 서비스의 화면 값 (PermsScreen, PermEdit 보드 글). 숫자는 체인 값이고 글은 서버가 만든다. 서비스 안 한 번에(perTxCap)가 0이면
 * 전역 한 번에 쓸 돈(PCL)이 그대로 적용되므로 그 값을 메모에 보인다.
 */
export function toServicePerm(service: { id: ServiceId; name: string; icon: IconName }, s: PermStatus, globalPerTx: bigint, opts: { paused: boolean; nowMs: number; subscription?: { label: string; nextAtMs: number | null } }): ServicePerm {
  const perTx = s.perTxCap > 0n && (globalPerTx === 0n || s.perTxCap < globalPerTx) ? s.perTxCap : globalPerTx;
  const ended = isEnded(s, opts.nowMs);
  // 끝나는 날이 없는 한도는 "계속"이다 (DR-39, DECISIONS.md): 줄을 빼지 않고 이 글을 쓴다
  // 구독 서비스 줄 (Perms 보드): 이름 "커피 구독", 오른쪽 위 "매주 월요일", 메모 "다음 결제 12월 7일". 켜진 구독이 없으면 다른 서비스와 같은 모양
  const sub = opts.subscription !== undefined && opts.subscription.nextAtMs !== null ? { label: opts.subscription.label, nextAtMs: opts.subscription.nextAtMs } : undefined;
  const until = sub !== undefined ? "매주 " + kstWeekdayName(sub.nextAtMs) + "요일" : s.expiresAtMs > 0 ? formatKstDate(s.expiresAtMs) + "까지" : UNTIL_ENDLESS;
  return {
    serviceId: service.id,
    name: sub === undefined ? service.name : sub.label + " 구독",
    ...(sub === undefined ? {} : { nextChargeAtMs: sub.nextAtMs }),
    icon: service.icon,
    enabled: s.enabled && !ended,
    perTxCap: s.perTxCap.toString(),
    periodLimit: s.periodLimit.toString(),
    windowSec: s.windowSec,
    expiresAtMs: s.expiresAtMs,
    used: s.used.toString(),
    resetAtMs: s.resetAtMs,
    text: {
      until: opts.paused ? until + ", 멈춤" : until,
      used: formatWon(s.used) + " 씀",
      limit: formatWon(s.periodLimit) + "까지",
      perTx: formatWon(perTx) + "까지",
      ...(sub !== undefined ? { memo: "다음 결제 " + formatKstDate(sub.nextAtMs) } : perTx > 0n ? { memo: "한 번에 " + formatWonShort(perTx) + "까지" } : {}),
      usedHelp: "지금까지 " + formatWon(s.used) + " 씀",
      ...(ended ? { ended: service.name + ", " + formatKstDate(s.expiresAtMs) + "에 끝남" } : {}),
    },
    ratio: ratio(s.used, s.periodLimit),
  };
}
