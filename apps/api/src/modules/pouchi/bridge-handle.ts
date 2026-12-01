/**
 * 앱의 `login()`, `openSignRequest()`가 주는 브리지 결과 글자 모양 (packages/pouchi-native/src/bridge-handle.ts와 같은 모양).
 * 네이티브 브리지의 결과는 서명된 봉투(envelope)와 PKCE 검증값(codeVerifier) 한 쌍이다. 앱은 이 쌍을 한 글자로 묶어
 * `PouchiLoginResult.value`, `SignResult.resultHandle`로 서버에 넘기고, 서버는 풀어서 파우치 SDK로 확인한다.
 * `requestId`는 서명 결과에만 있다 (앱이 `openSignRequest`에 받은 서버의 요청 id).
 */
export const BRIDGE_HANDLE_PREFIX = "pouchi-bridge:v1:";

export type BridgeHandle = { envelope: string; codeVerifier: string; requestId?: string };

export function encodeBridgeHandle(handle: BridgeHandle): string {
  return BRIDGE_HANDLE_PREFIX + Buffer.from(JSON.stringify(handle), "utf8").toString("base64url");
}

/** 모양이 틀리면 null. 값이 맞는지는 파우치 SDK가 서명으로 확인한다. */
export function decodeBridgeHandle(value: string): BridgeHandle | null {
  if (!value.startsWith(BRIDGE_HANDLE_PREFIX) || value.length > 32_768) return null;
  try {
    const raw: unknown = JSON.parse(Buffer.from(value.slice(BRIDGE_HANDLE_PREFIX.length), "base64url").toString("utf8"));
    if (typeof raw !== "object" || raw === null) return null;
    const { envelope, codeVerifier, requestId } = raw as Record<string, unknown>;
    if (typeof envelope !== "string" || typeof codeVerifier !== "string") return null;
    if (requestId !== undefined && typeof requestId !== "string") return null;
    return requestId === undefined ? { envelope, codeVerifier } : { envelope, codeVerifier, requestId };
  } catch {
    return null;
  }
}

/**
 * 서명 전의 봉투에서 requestId, flow, aud(앱 ID)만 읽는다 (확인하지 않은 값). SDK는 기대하는 requestId를 받아 서명, 발급자, 테넌트,
 * 앱 ID, 만료, PKCE를 모두 확인하므로, 여기서 읽은 값이 거짓이면 SDK가 거절한다. 로그인에는 서버에 미리 저장한 진행 중 작업이
 * 없어서 봉투가 주장하는 requestId를 쓴다 (한 번만 교환되는 세션 핸들이 재사용을 막는다).
 */
export function peekEnvelope(envelope: string): { requestId: string; flow: string; aud: string } | null {
  const parts = envelope.split(".");
  if (parts.length !== 3 || envelope.length > 16_384) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(parts[1] ?? "", "base64url").toString("utf8"));
    if (typeof claims !== "object" || claims === null) return null;
    const { requestId, flow, aud } = claims as Record<string, unknown>;
    return typeof requestId === "string" && requestId !== "" && typeof flow === "string" && typeof aud === "string" && aud !== "" ? { requestId, flow, aud } : null;
  } catch {
    return null;
  }
}
