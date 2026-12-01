import { createHmac, timingSafeEqual } from "node:crypto";
import {
  BRIDGE_SIGNATURE_HEADER,
  BRIDGE_SIGNATURE_PATTERN,
  BRIDGE_TIMESTAMP_HEADER,
  bridgeSignatureMessage,
  isBridgeTimestampFresh,
} from "@yongi/shared";

/** hex(HMAC-SHA256(비밀, `${ts}.${메서드}.${경로}.${원문 본문}`)). 서명할 글은 shared의 함수 하나 (api.md "내부 API"). */
export function computeSignature(secret: string, timestampSec: number, method: string, path: string, rawBody: string): string {
  return createHmac("sha256", secret).update(bridgeSignatureMessage(timestampSec, method, path, rawBody)).digest("hex");
}

/** 브리지 → api 요청에 붙일 헤더. */
export function signHeaders(secret: string, method: string, path: string, rawBody: string, nowMs: number): Record<string, string> {
  const ts = Math.floor(nowMs / 1000);
  return { [BRIDGE_TIMESTAMP_HEADER]: String(ts), [BRIDGE_SIGNATURE_HEADER]: computeSignature(secret, ts, method, path, rawBody) };
}

export type VerifyResult = { ok: true } | { ok: false; reason: "missing" | "stale" | "bad_signature" };

/** api → 브리지 요청 검증. 헤더 이름은 대소문자를 가리지 않는다 (node:http는 소문자로 준다). */
export function verifyRequest(
  secret: string,
  headers: Record<string, string | string[] | undefined>,
  method: string,
  path: string,
  rawBody: string,
  nowMs: number,
): VerifyResult {
  const pick = (name: string): string | undefined => {
    const v = headers[name.toLowerCase()] ?? headers[name];
    return Array.isArray(v) ? v[0] : v;
  };
  const tsRaw = pick(BRIDGE_TIMESTAMP_HEADER);
  const sig = pick(BRIDGE_SIGNATURE_HEADER);
  if (tsRaw === undefined || sig === undefined || !/^\d{1,12}$/.test(tsRaw)) return { ok: false, reason: "missing" };
  if (!BRIDGE_SIGNATURE_PATTERN.test(sig)) return { ok: false, reason: "bad_signature" };
  const ts = Number(tsRaw);
  if (!isBridgeTimestampFresh(ts, nowMs)) return { ok: false, reason: "stale" };
  const expected = Buffer.from(computeSignature(secret, ts, method, path, rawBody), "hex");
  const given = Buffer.from(sig, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "bad_signature" };
  return { ok: true };
}
