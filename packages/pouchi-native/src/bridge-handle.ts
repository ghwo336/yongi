/**
 * 네이티브 브리지 결과를 서버로 넘기는 글자 모양 (apps/api/src/modules/pouchi/bridge-handle.ts와 같은 모양, 두 쪽 시험이 접두사를 맞춘다).
 * 브리지의 결과는 서명된 봉투(envelope.token)와 PKCE 검증값(codeVerifier) 한 쌍이다. 앱은 열어 보지 않고 서버에 넘긴다.
 * 서명 결과에는 서버가 준 요청 id도 같이 묶는다 (서버가 어느 요청의 결과인지 대조한다).
 */
// Hermes에 있는 전역 (RN 타입 정의에는 없다)
declare function btoa(data: string): string;
declare function atob(data: string): string;

export const BRIDGE_HANDLE_PREFIX = "pouchi-bridge:v1:";

export type BridgeHandle = { envelope: string; codeVerifier: string; requestId?: string };

function base64url(text: string): string {
  // Hermes에는 Buffer가 없다. btoa는 있다 (UTF-8 바이트를 거쳐 만든다).
  const bytes = encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return btoa(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const bytes = atob(padded);
  let percent = "";
  for (let i = 0; i < bytes.length; i += 1) percent += "%" + bytes.charCodeAt(i).toString(16).padStart(2, "0");
  return decodeURIComponent(percent);
}

export function encodeBridgeHandle(handle: BridgeHandle): string {
  return BRIDGE_HANDLE_PREFIX + base64url(JSON.stringify(handle));
}

/**
 * 서버가 주는 요청 id(`p1.<본문>.<표시>`)에서 파우치 브리지에 넘길 transferIntentId를 꺼낸다.
 * 본문은 base64url JSON `{ s, t, k }`이고 t가 의도 id다. 표시(서버만 만든다)는 앱이 검사하지 않는다: 서버가 검사한다.
 * 이 모양이 아니면 요청 id 전체가 의도 id라고 본다.
 */
export function transferIntentIdOf(requestId: string): string {
  if (!requestId.startsWith("p1.")) return requestId;
  const body = requestId.slice(3).split(".")[0] ?? "";
  try {
    const parsed: unknown = JSON.parse(fromBase64url(body));
    const t = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>).t : undefined;
    return typeof t === "string" && t !== "" ? t : requestId;
  } catch {
    return requestId;
  }
}
