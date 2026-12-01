/** 내부는 UTC 밀리초, 표시는 KST(UTC+9, 서머타임 없음). */
export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type KstParts = {
  year: number;
  month: number; // 1 ~ 12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = 일요일
};

function assertFiniteMs(ms: number): void {
  if (!Number.isFinite(ms)) {
    throw new RangeError("시각은 유한한 밀리초여야 한다");
  }
}

export function kstParts(ms: number): KstParts {
  assertFiniteMs(ms);
  const d = new Date(ms + KST_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  };
}

/** KST 그 날 0시의 UTC 밀리초. */
export function kstDayStartMs(ms: number): number {
  assertFiniteMs(ms);
  return Math.floor((ms + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS;
}

/** KST 달력 날짜(연, 월, 일)의 0시를 UTC 밀리초로. */
export function kstDateToMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) - KST_OFFSET_MS;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function kstWeekdayName(ms: number): string {
  return WEEKDAYS[kstParts(ms).weekday] ?? "";
}

/** "12월 7일", withYear면 "2026년 12월 7일". */
export function formatKstDate(ms: number, options: { withYear?: boolean } = {}): string {
  const p = kstParts(ms);
  const md = String(p.month) + "월 " + String(p.day) + "일";
  return options.withYear ? String(p.year) + "년 " + md : md;
}

/** "오후 3:05", "오전 12:00". */
export function formatKstTime(ms: number): string {
  const p = kstParts(ms);
  const half = p.hour < 12 ? "오전" : "오후";
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return half + " " + String(hour12) + ":" + String(p.minute).padStart(2, "0");
}

/** "12월 7일 오후 3:05". */
export function formatKstDateTime(ms: number, options: { withYear?: boolean } = {}): string {
  return formatKstDate(ms, options) + " " + formatKstTime(ms);
}

/** 내역의 날짜 묶음 글: "오늘", "어제", 그 밖에는 날짜 (해가 다르면 연도 포함). */
export function formatDayLabel(ms: number, nowMs: number): string {
  const diffDays = Math.round((kstDayStartMs(nowMs) - kstDayStartMs(ms)) / DAY_MS);
  if (diffDays === 0) return "오늘";
  if (diffDays === 1) return "어제";
  return formatKstDate(ms, { withYear: kstParts(ms).year !== kstParts(nowMs).year });
}
