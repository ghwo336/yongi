/**
 * 구글 설치형(iOS) OAuth 클라이언트의 공개 값 계산 (순수 함수, 앱과 app.config.ts가 함께 쓴다).
 * 클라이언트 ID는 비밀이 아니다 (EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID). 시크릿은 없고 교환은 서버가 한다 (google-calendar.md).
 */
export const GOOGLE_CLIENT_ID_SUFFIX = ".apps.googleusercontent.com";

/** 1차는 일정 읽기 전용 하나만 (쓰기 범위 금지). 서버 허용 목록과 같다 (connections.service.ts). */
export const GOOGLE_CALENDAR_SCOPES: readonly string[] = ["https://www.googleapis.com/auth/calendar.events.readonly"];

/** `<id>.apps.googleusercontent.com` → `com.googleusercontent.apps.<id>`. 모양이 다르면 undefined. */
export function googleReversedClientId(clientId: string | undefined): string | undefined {
  const id = clientId?.trim() ?? "";
  if (!id.endsWith(GOOGLE_CLIENT_ID_SUFFIX)) return undefined;
  const head = id.slice(0, -GOOGLE_CLIENT_ID_SUFFIX.length);
  return head === "" ? undefined : "com.googleusercontent.apps." + head;
}

/** 설치형 클라이언트의 리디렉트 주소: `com.googleusercontent.apps.<id>:/oauthredirect`. */
export function googleRedirectUri(clientId: string | undefined): string | undefined {
  const scheme = googleReversedClientId(clientId);
  return scheme === undefined ? undefined : scheme + ":/oauthredirect";
}
