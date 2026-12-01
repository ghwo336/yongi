import { BRIDGE_SIGNATURE_HEADER, BRIDGE_TIMESTAMP_HEADER } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { computeSignature, signHeaders, verifyRequest } from "../src/hmac";

const SECRET = "s3cret-for-test";
const NOW = 1_800_000_000_000;
const BODY = '{"to":"+821012345678"}';

describe("HMAC", () => {
  it("서명한 요청은 통과한다 (소문자 헤더도)", () => {
    const h = signHeaders(SECRET, BODY, NOW);
    expect(verifyRequest(SECRET, h, BODY, NOW)).toEqual({ ok: true });
    const lower = { [BRIDGE_TIMESTAMP_HEADER.toLowerCase()]: h[BRIDGE_TIMESTAMP_HEADER], [BRIDGE_SIGNATURE_HEADER.toLowerCase()]: h[BRIDGE_SIGNATURE_HEADER] };
    expect(verifyRequest(SECRET, lower, BODY, NOW)).toEqual({ ok: true });
  });

  it("서명 값이 hex(HMAC(secret, ts.body))와 같다", () => {
    const ts = Math.floor(NOW / 1000);
    expect(signHeaders(SECRET, BODY, NOW)[BRIDGE_SIGNATURE_HEADER]).toBe(computeSignature(SECRET, ts, BODY));
  });

  it("본문이 바뀌면, 다른 비밀이면 거절한다", () => {
    const h = signHeaders(SECRET, BODY, NOW);
    expect(verifyRequest(SECRET, h, BODY + " ", NOW)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyRequest("other-secret", h, BODY, NOW)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("헤더가 없거나 모양이 틀리면 거절한다", () => {
    expect(verifyRequest(SECRET, {}, BODY, NOW)).toEqual({ ok: false, reason: "missing" });
    const h = signHeaders(SECRET, BODY, NOW);
    expect(verifyRequest(SECRET, { ...h, [BRIDGE_TIMESTAMP_HEADER]: "abc" }, BODY, NOW).ok).toBe(false);
    expect(verifyRequest(SECRET, { ...h, [BRIDGE_SIGNATURE_HEADER]: "zz" }, BODY, NOW)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("시각이 300초 넘게 어긋나면 거절한다 (경계 300초는 통과)", () => {
    const old = signHeaders(SECRET, BODY, NOW - 301_000);
    expect(verifyRequest(SECRET, old, BODY, NOW)).toEqual({ ok: false, reason: "stale" });
    const future = signHeaders(SECRET, BODY, NOW + 301_000);
    expect(verifyRequest(SECRET, future, BODY, NOW)).toEqual({ ok: false, reason: "stale" });
    expect(verifyRequest(SECRET, signHeaders(SECRET, BODY, NOW - 300_000), BODY, NOW)).toEqual({ ok: true });
  });
});
