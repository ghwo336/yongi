import { AuthRequest, CodeChallengeMethod, Prompt, ResponseType } from "expo-auth-session";
import type { AuthSessionResult } from "expo-auth-session";
import { Platform } from "react-native";
import { maybeCompleteAuthSession } from "expo-web-browser";
import { GOOGLE_CALENDAR_SCOPES, GOOGLE_CALENDAR_WRITE_SCOPES, googleRedirectUri } from "./google-client";

/** 구글 인가 창이 돌려준 것: 서버가 토큰으로 바꾼다 (`POST /connections/google/exchange`의 몸). */
export type GoogleAuthCode = { code: string; codeVerifier: string; redirectUri: string };

/**
 * 기기 구글 로그인 창 (PKCE 인가 코드). null = 사용자가 창을 닫음. 설정이 없거나 구글이 오류로 답하면 던진다.
 * 토큰은 앱이 받지 않는다: 코드와 검증값만 서버로 간다.
 */
export type GoogleAuthAdapter = {
  /** level `read_write`: "권한 더 주기" (calendar.events만 더 요청, 이미 받은 범위는 그대로). 없으면 읽기 연결 */
  authorize(level?: "read" | "read_write"): Promise<GoogleAuthCode | null>;
};

export class GoogleAuthUnavailableError extends Error {
  constructor(message: string = "구글 로그인 설정이 없다 (EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID)") {
    super(message);
    this.name = "GoogleAuthUnavailableError";
  }
}

const DISCOVERY = {
  authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenEndpoint: "https://oauth2.googleapis.com/token",
  revocationEndpoint: "https://oauth2.googleapis.com/revoke",
};

/** 창을 열고 닫는 부분만 갈아 끼울 수 있게 둔다 (시험은 가짜를 넣는다, 네트워크 없음). */
export type GoogleAuthPrompt = (request: AuthRequest) => Promise<AuthSessionResult>;

const defaultPrompt: GoogleAuthPrompt = (request) => request.promptAsync(DISCOVERY);

export function createGoogleAuth(clientId: string | undefined, prompt: GoogleAuthPrompt = defaultPrompt): GoogleAuthAdapter {
  return {
    async authorize(level = "read") {
      // iOS 설치형 클라이언트만 있다. 안드로이드는 따로 클라이언트가 필요해 열지 않는다 (리디렉트가 앱 라우터로 들어가는 것을 막는다)
      if (Platform.OS !== "ios") throw new GoogleAuthUnavailableError("구글 연결은 아직 iOS만 된다");
      const redirectUri = googleRedirectUri(clientId);
      if (clientId === undefined || redirectUri === undefined) throw new GoogleAuthUnavailableError();
      const request = new AuthRequest({
        clientId,
        redirectUri,
        scopes: [...(level === "read_write" ? GOOGLE_CALENDAR_WRITE_SCOPES : GOOGLE_CALENDAR_SCOPES)],
        responseType: ResponseType.Code,
        usePKCE: true,
        codeChallengeMethod: CodeChallengeMethod.S256,
        // 갱신 토큰은 오프라인 접근과 동의 화면이 있어야 매번 온다 (다시 연결할 때도, 테스트 모드 갱신 토큰은 7일쯤, google-calendar.md)
        // 이미 받은 범위는 그대로 둔다 (읽기로 다시 연결해도 쓰기 범위가 조용히 빠지지 않게)
        extraParams: { access_type: "offline", include_granted_scopes: "true" },
        prompt: Prompt.Consent,
      });
      const result = await prompt(request);
      if (result.type === "cancel" || result.type === "dismiss") return null;
      const code = result.type === "success" ? result.params.code : undefined;
      if (code === undefined || code === "" || request.codeVerifier === undefined) throw new Error("구글 로그인이 끝나지 않았다");
      return { code, codeVerifier: request.codeVerifier, redirectUri };
    },
  };
}

// 앱 링크로 돌아온 창을 닫는다 (iOS는 보통 필요 없지만 안드로이드, 웹에서 안전하다)
maybeCompleteAuthSession();
