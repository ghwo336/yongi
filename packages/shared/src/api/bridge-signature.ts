/**
 * 서버와 전화 브리지 사이 HMAC 서명 규칙 (api.md "내부 API"). 양쪽이 같은 규칙을 쓰도록 헤더 이름과 서명 대상 글을 여기 한 곳에 둔다.
 * `X-Timestamp`: 초 단위 타임스탬프, `X-Signature`: hex(HMAC-SHA256(공유 비밀, bridgeSignatureMessage(ts, 메서드, 경로, 본문))). 현재와 ±300초.
 * HMAC 계산은 각 쪽(Node crypto)이 한다. shared는 플랫폼 중립으로 둔다.
 */
export const BRIDGE_TIMESTAMP_HEADER = "X-Timestamp";
export const BRIDGE_SIGNATURE_HEADER = "X-Signature";
export const BRIDGE_SIGNATURE_TOLERANCE_SEC = 300;

/** 서명은 소문자 16진 64자만 받는다 (비교 전에 모양부터 거른다). */
export const BRIDGE_SIGNATURE_PATTERN = /^[0-9a-f]{64}$/;

/**
 * 서명 대상 글: `${초}.${메서드}.${경로}.${원문 본문}`. 메서드는 대문자, 경로는 쿼리 없이 선에 실린 그대로.
 * 메서드와 경로까지 묶어 서명 하나를 다른 경로나 다른 통화에 다시 쓰지 못하게 한다.
 */
export function bridgeSignatureMessage(timestampSec: number, method: string, path: string, rawBody: string): string {
  return String(timestampSec) + "." + method.toUpperCase() + "." + path + "." + rawBody;
}

/** 타임스탬프가 허용 범위 안인가 (초 단위, 현재와 ±300초). */
export function isBridgeTimestampFresh(timestampSec: number, nowMs: number): boolean {
  return Math.abs(Math.floor(nowMs / 1000) - timestampSec) <= BRIDGE_SIGNATURE_TOLERANCE_SEC;
}
