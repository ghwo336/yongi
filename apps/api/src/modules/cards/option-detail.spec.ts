import { describe, expect, it } from "vitest";
import { durationText } from "./option-detail";

describe("durationText (TrainDetail 소요)", () => {
  it("시간과 분", () => {
    expect(durationText(0, (2 * 60 + 40) * 60_000)).toBe("2시간 40분");
    expect(durationText(0, 60 * 60_000)).toBe("1시간");
    expect(durationText(0, 40 * 60_000)).toBe("40분");
    expect(durationText(5 * 60_000, 0)).toBe("0분");
  });
});
