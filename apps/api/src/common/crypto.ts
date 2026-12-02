import { bridgeSignatureMessage } from "@yongi/shared";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** 해시를 쓰는 곳마다 다른 키를 쓴다 (한 곳에서 만든 해시를 다른 곳에 내밀 수 없게). */
export type HashDomain = "session" | "consent" | "phone" | "market-limit" | "peer-ref";

/**
 * 서버 키로 묶은 해시 (세션 토큰, 확인 토큰). 원문 토큰은 저장하지 않는다.
 * 도메인 분리: 쓰임마다 비밀에서 따로 키를 뽑는다 (HMAC(비밀, 도메인 이름)). 같은 값이라도 세션 해시와 확인 해시가 다르다.
 */
export function keyedHash(secret: string, domain: HashDomain, value: string): string {
  const key = createHmac("sha256", secret).update(domain).digest();
  return createHmac("sha256", key).update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * 전화번호 같은 암호화 컬럼 (`*_enc`, 키 버전). AES-256-GCM, 키는 비밀 문자열을 SHA-256으로 늘린 값.
 * 형식: `v1:iv:tag:암호문` (base64url). 키 버전은 앞 칸이다. 원문은 로그에 남기지 않는다.
 */
const KEY_VERSION = "v1";

function aesKey(secret: string): Buffer {
  return createHash("sha256").update("yongi-enc:" + secret).digest();
}

export function encryptText(secret: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey(secret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [KEY_VERSION, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(":");
}

export function decryptText(secret: string, sealed: string): string {
  const [version, iv, tag, body] = sealed.split(":");
  if (version !== KEY_VERSION || iv === undefined || tag === undefined || body === undefined) {
    throw new Error("알 수 없는 암호문 형식");
  }
  const decipher = createDecipheriv("aes-256-gcm", aesKey(secret), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

/** 서버와 브리지 사이 HMAC (api.md 내부 API). 서명 대상 글은 shared의 bridgeSignatureMessage가 정한다. */
export function signInternal(secret: string, timestampSec: number, method: string, path: string, rawBody: string): string {
  return createHmac("sha256", secret).update(bridgeSignatureMessage(timestampSec, method, path, rawBody)).digest("hex");
}
