import { BRIDGE_SIGNATURE_HEADER, BRIDGE_TIMESTAMP_HEADER } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { computeSignature, signHeaders, verifyRequest } from "../src/hmac";

const SECRET = "s3cret-for-test";
const NOW = 1_800_000_000_000;
const BODY = '{"to":"+821012345678"}';
const sign = (nowMs = NOW, method = "POST", path = "/calls", body = BODY) => signHeaders(SECRET, method, path, body, nowMs);
const verify = (h: Record<string, string>, over: { method?: string; path?: string; body?: string; secret?: string } = {}) =>
  verifyRequest(over.secret ?? SECRET, h, over.method ?? "POST", over.path ?? "/calls", over.body ?? BODY, NOW);

describe("HMAC", () => {
  it("서명한 요청은 통과한다 (소문자 헤더도)", () => {
    const h = sign();
    expect(verify(h)).toEqual({ ok: true });
    const lower = { [BRIDGE_TIMESTAMP_HEADER.toLowerCase()]: h[BRIDGE_TIMESTAMP_HEADER], [BRIDGE_SIGNATURE_HEADER.toLowerCase()]: h[BRIDGE_SIGNATURE_HEADER] };
    expect(verifyRequest(SECRET, lower, "POST", "/calls", BODY, NOW)).toEqual({ ok: true });
  });

  it("서명 값이 hex(HMAC(secret, ts.METHOD.path.body))와 같다", () => {
    const ts = Math.floor(NOW / 1000);
    expect(sign()[BRIDGE_SIGNATURE_HEADER]).toBe(computeSignature(SECRET, ts, "POST", "/calls", BODY));
    expect(sign()[BRIDGE_SIGNATURE_HEADER]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("본문, 비밀, 경로, 메서드 중 하나라도 다르면 거절한다 (서명 재사용 막기)", () => {
    const h = sign();
    expect(verify(h, { body: BODY + " " })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verify(h, { secret: "other-secret" })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verify(h, { path: "/calls/call-2/hangup" })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verify(h, { method: "GET" })).toEqual({ ok: false, reason: "bad_signature" });
    const hangupA = sign(NOW, "POST", "/calls/a/hangup", "");
    expect(verify(hangupA, { path: "/calls/b/hangup", body: "" })).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("헤더가 없거나 모양이 틀리면 거절한다 (소문자 16진 64자만)", () => {
    expect(verifyRequest(SECRET, {}, "POST", "/calls", BODY, NOW)).toEqual({ ok: false, reason: "missing" });
    const h = sign();
    expect(verify({ ...h, [BRIDGE_TIMESTAMP_HEADER]: "abc" }).ok).toBe(false);
    expect(verify({ ...h, [BRIDGE_SIGNATURE_HEADER]: "zz" })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verify({ ...h, [BRIDGE_SIGNATURE_HEADER]: (h[BRIDGE_SIGNATURE_HEADER] as string).toUpperCase() })).toEqual({ ok: false, reason: "bad_signature" });
    expect(verify({ ...h, [BRIDGE_SIGNATURE_HEADER]: (h[BRIDGE_SIGNATURE_HEADER] as string) + "00" })).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("시각이 300초 넘게 어긋나면 거절한다 (경계 300초는 통과)", () => {
    expect(verify(sign(NOW - 301_000))).toEqual({ ok: false, reason: "stale" });
    expect(verify(sign(NOW + 301_000))).toEqual({ ok: false, reason: "stale" });
    expect(verify(sign(NOW - 300_000))).toEqual({ ok: true });
  });
});
