/**
 * 구글 설치형(iOS) OAuth 클라이언트의 공개 값 계산 (순수 함수, 앱과 app.config.ts가 함께 쓴다).
 * 클라이언트 ID는 비밀이 아니다 (EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID). 시크릿은 없고 교환은 서버가 한다 (google-calendar.md).
 */
export const GOOGLE_CLIENT_ID_SUFFIX = ".apps.googleusercontent.com";

/** 처음 연결은 일정 읽기 전용 하나만 요청한다. 서버 허용 목록의 부분이다 (connections.service.ts). */
export const GOOGLE_CALENDAR_SCOPES: readonly string[] = ["https://www.googleapis.com/auth/calendar.events.readonly"];

/**
 * "권한 더 주기" (증분 동의, Y-31, Q-87): 일정 만들기를 고른 사용자에게만 `calendar.events`를 더 요청한다. 이 범위 하나만 더하고 (`include_granted_scopes`로 읽기는 그대로),
 * 이 밖의 쓰기 범위는 요청하지 않는다. 일정을 만들 때마다 카드로 묻는다 (쓰기 확인 카드).
 */
export const GOOGLE_CALENDAR_WRITE_SCOPES: readonly string[] = ["https://www.googleapis.com/auth/calendar.events"];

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
