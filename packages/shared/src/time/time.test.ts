import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  WINDOW_SEC,
  formatDayLabel,
  formatKstDate,
  formatKstClockRange,
  formatKstDateTime,
  formatKstDay,
  formatKstDayTime,
  formatKstTime,
  formatWindowLabel,
  kstDateToMs,
  kstDayStartMs,
  kstParts,
  kstWeekdayName,
  periodWindowMs,
  periodWindowSec,
} from "./index";

// 2026-12-07 15:05:09 KST = 2026-12-07 06:05:09 UTC
const T = Date.UTC(2026, 11, 7, 6, 5, 9);

describe("KST 표시", () => {
  it("부분", () => {
    expect(kstParts(T)).toEqual({ year: 2026, month: 12, day: 7, hour: 15, minute: 5, second: 9, weekday: 1 });
    expect(kstWeekdayName(T)).toBe("월");
  });

  it("UTC 날짜가 달라지는 경계: 15:00 UTC는 KST 다음 날 0시", () => {
    const utc1459 = Date.UTC(2026, 11, 7, 14, 59, 59);
    const utc1500 = Date.UTC(2026, 11, 7, 15, 0, 0);
    expect(formatKstDate(utc1459)).toBe("12월 7일");
    expect(formatKstDate(utc1500)).toBe("12월 8일");
    expect(kstDayStartMs(utc1500)).toBe(utc1500);
    expect(kstDayStartMs(utc1459)).toBe(utc1500 - DAY_MS);
  });

  it("글", () => {
    expect(formatKstDate(T)).toBe("12월 7일");
    expect(formatKstDate(T, { withYear: true })).toBe("2026년 12월 7일");
    expect(formatKstTime(T)).toBe("오후 3:05");
    expect(formatKstDateTime(T)).toBe("12월 7일 오후 3:05");
  });

  it("화면 글 짧은 꼴 (DR-94): 요일은 날짜에 붙이고, 범위는 24시간 ~", () => {
    expect(formatKstDay(T)).toBe("12월 7일(월)");
    expect(formatKstDay(T, { withYear: true })).toBe("2026년 12월 7일(월)");
    expect(formatKstDayTime(T)).toBe("12월 7일(월) 오후 3:05");
    expect(formatKstDayTime(T)).not.toContain(" (");
    expect(formatKstClockRange(kstDateToMs(2026, 12, 7) + 10 * 3600_000, kstDateToMs(2026, 12, 7) + 18 * 3600_000)).toBe("10:00~18:00");
    expect(formatKstClockRange(kstDateToMs(2026, 12, 7) + 9 * 3600_000 + 30 * 60_000, kstDateToMs(2026, 12, 7) + 21 * 3600_000 + 5 * 60_000)).toBe("09:30~21:05");
  });

  it("12시간제 경계", () => {
    expect(formatKstTime(kstDateToMs(2026, 12, 7))).toBe("오전 12:00");
    expect(formatKstTime(kstDateToMs(2026, 12, 7) + 12 * 3600_000)).toBe("오후 12:00");
    expect(formatKstTime(kstDateToMs(2026, 12, 7) + 23 * 3600_000 + 59 * 60_000)).toBe("오후 11:59");
  });

  it("날짜 묶음 글", () => {
    expect(formatDayLabel(T, T + 3600_000)).toBe("오늘");
    expect(formatDayLabel(T - DAY_MS, T)).toBe("어제");
    expect(formatDayLabel(T - 3 * DAY_MS, T)).toBe("12월 4일");
    expect(formatDayLabel(Date.UTC(2025, 5, 1), T)).toBe("2025년 6월 1일");
  });

  it("유한하지 않은 시각은 던진다", () => {
    expect(() => kstParts(Number.NaN)).toThrow();
  });
});

describe("기간 한도 창", () => {
  it("창은 floor(now / window) * window에서 시작한다", () => {
    expect(periodWindowSec(0, WINDOW_SEC.week)).toEqual({ startSec: 0, resetAtSec: WINDOW_SEC.week });
    expect(periodWindowSec(1_000_000, 86_400)).toEqual({ startSec: 950_400, resetAtSec: 1_036_800 });
  });

  it("창 끝 1초 전과 후 (컨트랙트 경계 시험과 같은 모양)", () => {
    const w = 86_400;
    const start = 10 * w;
    expect(periodWindowSec(start + w - 1, w).startSec).toBe(start);
    expect(periodWindowSec(start + w, w).startSec).toBe(start + w);
    expect(periodWindowSec(start, w).resetAtSec).toBe(start + w);
  });

  it("밀리초 버전은 같은 창", () => {
    const w = periodWindowMs(950_400_000 + 999, 86_400);
    expect(w).toEqual({ startMs: 950_400_000, resetAtMs: 1_036_800_000 });
  });

  it("잘못된 창은 던진다", () => {
    expect(() => periodWindowSec(10, 0)).toThrow();
    expect(() => periodWindowSec(10, -5)).toThrow();
    expect(() => periodWindowSec(10, 1.5)).toThrow();
    expect(() => periodWindowSec(-1, 60)).toThrow();
  });

  it("창 이름", () => {
    expect(formatWindowLabel(WINDOW_SEC.day)).toBe("하루");
    expect(formatWindowLabel(WINDOW_SEC.week)).toBe("7일");
    expect(formatWindowLabel(WINDOW_SEC.month)).toBe("30일");
    expect(formatWindowLabel(3600)).toBe("3600초");
  });
});
