/**
 * 구글 OAuth 토큰 교환과 폐기 (서버만 한다: 클라이언트 시크릿은 서버에만 있다, google-calendar.md).
 * 포트로 두어 시험은 가짜를 넣는다 (시험에서 구글을 부르지 않는다). 기본 구현만 fetch를 쓴다.
 */
export const GOOGLE_OAUTH = "GOOGLE_OAUTH";

export type GoogleTokens = { accessToken: string; refreshToken?: string; expiresInSec: number; scopes: string[] };

export type GoogleRefreshed = { accessToken: string; refreshToken?: string; expiresInSec: number };

/**
 * `rejected`: 구글이 코드(갱신 토큰)를 받아 주지 않았다 (만료, 이미 씀, 검증값 불일치). `unavailable`: 닿지 않았다.
 * `misconfigured`: 구글이 우리 클라이언트를 알아보지 못했다 (401, invalid_client): 사용자 탓이 아니라 서버 설정 불일치.
 */
export class GoogleOAuthError extends Error {
  constructor(readonly kind: "rejected" | "unavailable" | "misconfigured", message: string) {
    super(message);
    this.name = "GoogleOAuthError";
  }
}

export interface GoogleOAuthPort {
  exchange(args: { code: string; codeVerifier: string; redirectUri: string; clientId: string; clientSecret?: string }): Promise<GoogleTokens>;
  /**
   * 갱신 토큰으로 새 액세스 토큰을 받는다 (교환과 같은 클라이언트 ID, 시크릿은 있을 때만). `rejected`는 구글이 갱신 토큰을 거절한 것(invalid_grant: 폐기, 만료,
   * 테스트 모드 7일): 다시 연결해야 한다. 구글이 새 갱신 토큰을 같이 주면 `refreshToken`에 담긴다 (없으면 옛 것을 계속 쓴다).
   */
  refresh(args: { refreshToken: string; clientId: string; clientSecret?: string }): Promise<GoogleRefreshed>;
  /** 토큰 폐기. 실패해도 던지지 않고 false (끊기는 이미 사용자 쪽에서 끝났다). */
  revoke(token: string): Promise<boolean>;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const TIMEOUT_MS = 8000;

/** 실제 구글 호출. 자동으로 다시 부르지 않는다. 응답 본문과 토큰은 로그와 오류 글에 넣지 않는다. */
export class FetchGoogleOAuth implements GoogleOAuthPort {
  async exchange(args: { code: string; codeVerifier: string; redirectUri: string; clientId: string; clientSecret?: string }): Promise<GoogleTokens> {
    let res: Response;
    try {
      res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: args.code,
          code_verifier: args.codeVerifier,
          redirect_uri: args.redirectUri,
          client_id: args.clientId,
          // 설치형(iOS) 클라이언트는 시크릿이 없다: 있을 때만 보낸다
          ...(args.clientSecret === undefined || args.clientSecret === "" ? {} : { client_secret: args.clientSecret }),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new GoogleOAuthError("unavailable", "구글에 닿지 않았다");
    }
    if (res.status >= 500 || res.status === 429) throw new GoogleOAuthError("unavailable", "구글이 지금 답하지 못한다");
    if (res.status === 401 || (!res.ok && (await res.clone().json().then((b: { error?: unknown }) => b.error === "invalid_client" || b.error === "unauthorized_client", () => false)))) throw new GoogleOAuthError("misconfigured", "구글이 클라이언트를 알아보지 못했다");
    if (!res.ok) throw new GoogleOAuthError("rejected", "구글이 코드를 받아 주지 않았다");
    const body = (await res.json().catch(() => null)) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown } | null;
    if (body === null || typeof body.access_token !== "string" || typeof body.expires_in !== "number") throw new GoogleOAuthError("unavailable", "구글 응답 모양이 다르다");
    return {
      accessToken: body.access_token,
      ...(typeof body.refresh_token === "string" ? { refreshToken: body.refresh_token } : {}),
      expiresInSec: body.expires_in,
      scopes: typeof body.scope === "string" ? body.scope.split(" ").filter((s) => s !== "") : [],
    };
  }

  async refresh(args: { refreshToken: string; clientId: string; clientSecret?: string }): Promise<GoogleRefreshed> {
    let res: Response;
    try {
      res = await fetch(TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: args.refreshToken,
          client_id: args.clientId,
          ...(args.clientSecret === undefined || args.clientSecret === "" ? {} : { client_secret: args.clientSecret }),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new GoogleOAuthError("unavailable", "구글에 닿지 않았다");
    }
    if (res.status >= 500 || res.status === 429) throw new GoogleOAuthError("unavailable", "구글이 지금 답하지 못한다");
    if (!res.ok) {
      const error = await res.json().then((b: { error?: unknown }) => b.error, () => undefined);
      // 갱신 토큰이 정말 죽은 경우(invalid_grant)만 다시 연결이 필요하다. 그 밖의 4xx(invalid_request, unsupported_grant_type, invalid_client,
      // unauthorized_client, 읽을 수 없는 본문)는 우리 쪽 설정이나 요청 문제라 연결을 끊지 않는다.
      if (error === "invalid_grant") throw new GoogleOAuthError("rejected", "구글이 갱신 토큰을 받아 주지 않았다");
      throw new GoogleOAuthError("misconfigured", "구글이 갱신 요청을 받아 주지 않았다 (설정 확인)");
    }
    const body = (await res.json().catch(() => null)) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown } | null;
    if (body === null || typeof body.access_token !== "string" || typeof body.expires_in !== "number") throw new GoogleOAuthError("unavailable", "구글 응답 모양이 다르다");
    return { accessToken: body.access_token, ...(typeof body.refresh_token === "string" ? { refreshToken: body.refresh_token } : {}), expiresInSec: body.expires_in };
  }

  async revoke(token: string): Promise<boolean> {
    try {
      const res = await fetch(REVOKE_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
