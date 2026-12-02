import type { ConfirmCard, FactLine } from "@yongi/shared";
import { formatKstDate, formatWon, kstWeekdayName, withParticle } from "@yongi/shared";
import type { SubscriptionPlan, SubscriptionRound } from "./errand-record";

/**
 * 구독 카드 글 (Recurring, SubRound 보드 글 그대로). 주기는 주 단위(7일)만 보드가 있다: 다른 주기는 글의 출처가 없어 만들지 않는다 (호출한 쪽이 거절).
 * 시간대 이름은 보드에 "아침"뿐이라, 그 밖의 시각은 시각만 쓴다.
 */
export const WEEK_SEC = 7 * 24 * 3600;

const kstHour = (ms: number): number => new Date(ms + 9 * 3_600_000).getUTCHours();
const kstMinute = (ms: number): number => new Date(ms + 9 * 3_600_000).getUTCMinutes();

/** "8시" 또는 "8시 30분" (24시간 표기를 12시간으로). */
export function hourText(ms: number): string {
  const h = kstHour(ms);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const m = kstMinute(ms);
  return String(h12) + "시" + (m === 0 ? "" : " " + String(m) + "분");
}

/** 보드의 "아침 8시" 모양: 보드에 있는 시간대 이름은 "아침"뿐이라 5시부터 11시만 붙이고, 나머지는 이름 없이 24시간 시각만 쓴다 (없는 글을 지어내지 않는다). */
export function clockText(ms: number): string {
  const h = kstHour(ms);
  if (h >= 5 && h < 12) return "아침 " + hourText(ms);
  return String(h) + "시" + (kstMinute(ms) === 0 ? "" : " " + String(kstMinute(ms)) + "분");
}

/** "12월 7일 월요일 아침 8시". */
export function roundWhenText(ms: number): string {
  return formatKstDate(ms) + " " + kstWeekdayName(ms) + "요일 " + clockText(ms);
}

/** 계획의 마지막 회차 시각 (끝나는 날이 정해졌으면 그것, 아니면 횟수로). 둘 다 없으면 없다. */
export function planLastRoundMs(plan: SubscriptionPlan): number | undefined {
  const byRounds = plan.rounds === undefined ? undefined : plan.firstAtMs + (plan.rounds - 1) * plan.periodSec * 1000;
  if (plan.endsAtMs !== undefined && byRounds !== undefined) return Math.min(plan.endsAtMs, byRounds);
  return plan.endsAtMs ?? byRounds;
}

/** 구독 시작 카드 (Recurring 보드): action limit, 토큰 붙음. "정하고 시작"이 한도 서명으로 간다 (Q-28). */
export function subscriptionStartCard(input: { errandId: string; plan: SubscriptionPlan; token: string; expiresAtMs: number }): ConfirmCard {
  const { plan } = input;
  const last = planLastRoundMs(plan);
  const lines: FactLine[] = [
    { label: "언제", value: "매주 " + kstWeekdayName(plan.firstAtMs) + "요일 " + hourText(plan.firstAtMs) },
    { label: "한 번에", value: formatWon(BigInt(plan.amountAokrw)), tone: "strong" },
    ...(last === undefined ? [] : [{ label: "기간", value: formatKstDate(last) + "까지" }]),
  ];
  return {
    errandId: input.errandId,
    action: "limit",
    variant: "limit",
    say: "매주 " + kstWeekdayName(plan.firstAtMs) + "요일 " + clockText(plan.firstAtMs) + "에 " + withParticle(plan.productName, "을/를") + " 시킬게용. 결제 전에는 매번 물어볼게용.",
    lines,
    // 끝나는 날은 한도 서명의 만료로 체인이 지킨다 (끝난 뒤에는 체인이 막는다)
    notes: last === undefined ? [] : [{ icon: "shield", text: "끝나면 저절로 멈추고 더 안 나가요", chain: true }],
    primary: { label: "정하고 시작", action: { do: "confirm" } },
    secondary: { label: "다음에", action: { do: "decline" } },
    consentToken: input.token,
    expiresAtMs: input.expiresAtMs,
  };
}

/** 회차 확인 카드 (SubRound 보드). 건너뛰면 이번 회차만 빠진다. */
export function subscriptionRoundCard(input: { errandId: string; round: SubscriptionRound; amountAokrw: bigint; token: string; expiresAtMs: number; withinPermission: boolean }): ConfirmCard {
  const { round } = input;
  const lines: FactLine[] = [
    { label: "언제", value: roundWhenText(round.atMs) },
    { label: "한 번에", value: formatWon(input.amountAokrw), tone: "strong" },
    ...(round.nextAtMs === null ? [] : [{ label: "다음 회차", value: formatKstDate(round.nextAtMs) }]),
  ];
  return {
    errandId: input.errandId,
    action: "pay",
    variant: "pay",
    say: "이번 주 " + round.productName + " " + formatWon(input.amountAokrw) + " 결제할까용?",
    lines,
    notes: input.withinPermission ? [{ icon: "shield", text: round.label + " 구독 권한 안이에요", chain: true }] : [],
    primary: { label: "결제해", action: { do: "confirm" } },
    secondary: { label: "이번 주는 건너뛸래", action: { do: "decline" } },
    consentToken: input.token,
    expiresAtMs: input.expiresAtMs,
  };
}

/**
 * 구독 그만두기 확인 카드 (돈이 나가지 않는 확인, 토큰은 시작 카드의 심부름에 묶인다). 시안 보드가 없어 글은 기존 취소 카드 글("정말 취소할까용?", "그대로 둘래")에
 * 맞춘 고른 값이다 (보고 대상). 방패 문장은 없다: 그만두는 것은 서버가 하는 일이지 체인이 막는 일이 아니다.
 */
export function subscriptionCancelCard(input: { errandId: string; subscriptionId: string; label: string; nextAtMs: number | null; token: string; expiresAtMs: number }): ConfirmCard {
  return {
    errandId: input.errandId,
    action: "cancel",
    variant: "pay",
    title: input.label + " 구독을 그만둘까요?",
    say: "정말 그만둘까용?",
    lines: input.nextAtMs === null ? [] : [{ label: "다음 회차", value: roundWhenText(input.nextAtMs) }],
    notes: [{ icon: "info", text: "그만두면 다음 회차부터 물어보지 않아요", chain: false }],
    primary: { label: "그만두기", action: { do: "cancel", subscriptionId: input.subscriptionId } },
    secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
    consentToken: input.token,
    expiresAtMs: input.expiresAtMs,
  };
}
