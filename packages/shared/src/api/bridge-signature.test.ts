import { describe, expect, it } from "vitest";
import { BRIDGE_SIGNATURE_PATTERN, bridgeSignatureMessage, isBridgeTimestampFresh } from "./bridge-signature";

describe("bridge 서명 규칙", () => {
  it("서명 대상은 `<초>.<메서드>.<경로>.<본문 그대로>`", () => {
    expect(bridgeSignatureMessage(1_800_000_000, "POST", "/internal/calls/events", '[{"seq":1}]')).toBe('1800000000.POST./internal/calls/events.[{"seq":1}]');
    expect(bridgeSignatureMessage(5, "post", "/calls", "")).toBe("5.POST./calls.");
  });
  it("다른 경로나 메서드면 글이 다르다", () => {
    expect(bridgeSignatureMessage(5, "POST", "/calls/a/hangup", "")).not.toBe(bridgeSignatureMessage(5, "POST", "/calls/b/hangup", ""));
    expect(bridgeSignatureMessage(5, "POST", "/x", "")).not.toBe(bridgeSignatureMessage(5, "GET", "/x", ""));
  });
  it("서명 모양은 소문자 16진 64자", () => {
    expect(BRIDGE_SIGNATURE_PATTERN.test("a".repeat(64))).toBe(true);
    expect(BRIDGE_SIGNATURE_PATTERN.test("A".repeat(64))).toBe(false);
    expect(BRIDGE_SIGNATURE_PATTERN.test("a".repeat(63))).toBe(false);
    expect(BRIDGE_SIGNATURE_PATTERN.test("g".repeat(64))).toBe(false);
  });
  it("타임스탬프는 ±300초", () => {
    const now = 1_800_000_000_000;
    expect(isBridgeTimestampFresh(1_800_000_000, now)).toBe(true);
    expect(isBridgeTimestampFresh(1_800_000_000 - 300, now)).toBe(true);
    expect(isBridgeTimestampFresh(1_800_000_000 - 301, now)).toBe(false);
    expect(isBridgeTimestampFresh(1_800_000_000 + 301, now)).toBe(false);
  });
});
