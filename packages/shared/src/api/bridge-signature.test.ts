import { describe, expect, it } from "vitest";
import { bridgeSignatureMessage, isBridgeTimestampFresh } from "./bridge-signature";

describe("bridge 서명 규칙", () => {
  it("서명 대상은 `<초>.<본문 그대로>`", () => {
    expect(bridgeSignatureMessage(1_800_000_000, '[{"seq":1}]')).toBe('1800000000.[{"seq":1}]');
    expect(bridgeSignatureMessage(5, "")).toBe("5.");
  });
  it("타임스탬프는 ±300초", () => {
    const now = 1_800_000_000_000;
    expect(isBridgeTimestampFresh(1_800_000_000, now)).toBe(true);
    expect(isBridgeTimestampFresh(1_800_000_000 - 300, now)).toBe(true);
    expect(isBridgeTimestampFresh(1_800_000_000 - 301, now)).toBe(false);
    expect(isBridgeTimestampFresh(1_800_000_000 + 301, now)).toBe(false);
  });
});
