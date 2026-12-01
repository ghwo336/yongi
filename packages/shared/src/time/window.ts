/** 서비스 기간 한도의 창 (ErrandRouter와 같은 계산, docs/wiki/tech/contracts/errand-router.md).
 * 창은 `floor(now / windowSec) * windowSec`에서 시작하는 고정 창이다 (굴러가는 창이 아니다). */
export const WINDOW_SEC = {
  day: 24 * 60 * 60,
  week: 7 * 24 * 60 * 60,
  month: 30 * 24 * 60 * 60,
} as const;

export type PeriodWindowSec = { startSec: number; resetAtSec: number };
export type PeriodWindowMs = { startMs: number; resetAtMs: number };

function assertWindowSec(windowSec: number): void {
  if (!Number.isSafeInteger(windowSec) || windowSec <= 0) {
    throw new RangeError("windowSec는 0보다 큰 정수(초)여야 한다");
  }
}

export function periodWindowSec(nowSec: number, windowSec: number): PeriodWindowSec {
  assertWindowSec(windowSec);
  if (!Number.isSafeInteger(nowSec) || nowSec < 0) {
    throw new RangeError("nowSec는 0 이상의 정수(초)여야 한다");
  }
  const startSec = Math.floor(nowSec / windowSec) * windowSec;
  return { startSec, resetAtSec: startSec + windowSec };
}

export function periodWindowMs(nowMs: number, windowSec: number): PeriodWindowMs {
  const w = periodWindowSec(Math.floor(nowMs / 1000), windowSec);
  return { startMs: w.startSec * 1000, resetAtMs: w.resetAtSec * 1000 };
}

/** 사용자 화면의 창 이름: 하루, 7일, 30일, 그 밖은 "N일" (86400의 배수일 때) 또는 "N초". */
export function formatWindowLabel(windowSec: number): string {
  assertWindowSec(windowSec);
  if (windowSec === WINDOW_SEC.day) return "하루";
  if (windowSec % WINDOW_SEC.day === 0) return String(windowSec / WINDOW_SEC.day) + "일";
  return String(windowSec) + "초";
}
