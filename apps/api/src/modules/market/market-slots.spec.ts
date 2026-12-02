import { describe, expect, it } from "vitest";
import { parseSlot } from "./market-slots";

const KST_1900 = Date.UTC(2026, 11, 4, 10, 0, 0); // 2026-12-04 19:00 KST

describe("parseSlot (시간대와 상관없는 만날 시각 읽기)", () => {
  it("시차가 없으면 한국 시간으로 읽는다", () => {
    expect(parseSlot("2026-12-04T19:00")).toBe(KST_1900);
    expect(parseSlot("2026-12-04T19:00:00")).toBe(KST_1900);
  });

  it("시차가 있으면 그대로 따른다", () => {
    expect(parseSlot("2026-12-04T10:00:00Z")).toBe(KST_1900);
    expect(parseSlot("2026-12-04T19:00:00+09:00")).toBe(KST_1900);
    expect(parseSlot("2026-12-04T05:00:00-05:00")).toBe(KST_1900);
    expect(parseSlot("2026-12-04T10:00:00.000Z")).toBe(KST_1900);
  });

  it("서버 시간대(TZ)를 바꿔도 값이 같다", () => {
    const before = process.env.TZ;
    try {
      for (const tz of ["UTC", "Asia/Seoul", "America/Los_Angeles", "Pacific/Auckland"]) {
        process.env.TZ = tz;
        expect(parseSlot("2026-12-04T19:00"), tz).toBe(KST_1900);
        expect(parseSlot("2026-12-04T10:00:00Z"), tz).toBe(KST_1900);
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("날짜 꼴이 아니거나 없는 날이면 받지 않는다", () => {
    for (const bad of ["", "평일 저녁", "2026-12-04", "2026-12-04 19:00", "2026-02-30T19:00", "2026-13-01T10:00", "2026-12-04T24:00", "2026-12-04T19:60", "2026-12-04T19:00+25:00", "12/4 7pm", "2026-12-04T19:00 카톡"]) {
      expect(parseSlot(bad), bad).toBeNull();
    }
  });
});
