import { CALL_HOURS_KST } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { callOutsideHoursCard, inCallWindow, nextCallWindowStartMs } from "./call-cards";
import type { ErrandRecord, StoredCall } from "./errand-record";

const kst = (h: number, min = 0): number => Date.UTC(2026, 11, 5, h - 9, min, 0);

describe("전화 시간대는 shared 설정 CALL_HOURS_KST를 따른다", () => {
  it("시작 시각부터 끝 시각 직전까지만 안이고, 다음 시작은 그 값에서 센다", () => {
    const { startHour, endHour } = CALL_HOURS_KST;
    expect(inCallWindow(kst(startHour))).toBe(true);
    expect(inCallWindow(kst(startHour, 0) - 1)).toBe(false);
    expect(inCallWindow(kst(endHour) - 1)).toBe(true);
    expect(inCallWindow(kst(endHour))).toBe(false);
    expect(nextCallWindowStartMs(kst(startHour + 1))).toBe(kst(startHour + 1));
    expect(nextCallWindowStartMs(kst(endHour))).toBe(kst(startHour) + 24 * 3600_000);
    expect(nextCallWindowStartMs(kst(startHour) - 3600_000)).toBe(kst(startHour));
  });

  it("카드 글(보드의 문구)이 설정 값과 어긋나지 않는다: 값이 바뀌면 이 시험이 먼저 깨져 글을 고치게 한다", () => {
    expect(CALL_HOURS_KST).toEqual({ startHour: 9, endHour: 21 });
    const card = callOutsideHoursCard({ id: "e1" } as ErrandRecord, { label: "가게" } as StoredCall, kst(9) + 24 * 3600_000, kst(22), "tok", kst(22) + 300_000);
    expect(card.lines.find((l) => l.label === "걸 수 있는 시간")?.value).toBe("오전 9시부터 오후 9시까지");
  });
});
