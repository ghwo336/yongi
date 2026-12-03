import { afterEach, describe, expect, it, vi } from "vitest";
import { FetchGoogleOAuth, GoogleOAuthError } from "./google-oauth";

const args = { code: "c", codeVerifier: "v", redirectUri: "com.googleusercontent.apps.x:/oauthredirect", clientId: "cid" };
const ok = () => new Response(JSON.stringify({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid https://www.googleapis.com/auth/calendar.events.readonly" }), { status: 200 });

describe("FetchGoogleOAuth (fetch를 가짜로 바꾼다, 구글을 부르지 않는다)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("시크릿이 없으면 client_secret 칸을 보내지 않는다 (설치형 클라이언트)", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    const tokens = await new FetchGoogleOAuth().exchange(args);
    const sent = new URLSearchParams(String((fetchMock.mock.calls[0] as unknown as [string, { body: URLSearchParams }])[1].body));
    expect(sent.get("client_id")).toBe("cid");
    expect(sent.get("code_verifier")).toBe("v");
    expect(sent.get("redirect_uri")).toBe(args.redirectUri);
    expect(sent.has("client_secret")).toBe(false);
    expect(tokens).toMatchObject({ accessToken: "a", refreshToken: "r", expiresInSec: 3600 });
    expect(tokens.scopes).toContain("https://www.googleapis.com/auth/calendar.events.readonly");
  });

  it("시크릿이 있으면 보낸다", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    await new FetchGoogleOAuth().exchange({ ...args, clientSecret: "s" });
    const sent = new URLSearchParams(String((fetchMock.mock.calls[0] as unknown as [string, { body: URLSearchParams }])[1].body));
    expect(sent.get("client_secret")).toBe("s");
  });

  it("401이거나 invalid_client이면 misconfigured (사용자 코드 문제가 아니다)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    await expect(new FetchGoogleOAuth().exchange(args)).rejects.toMatchObject({ kind: "misconfigured" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid_client" }), { status: 400 })));
    await expect(new FetchGoogleOAuth().exchange(args)).rejects.toMatchObject({ kind: "misconfigured" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "unauthorized_client" }), { status: 400 })));
    await expect(new FetchGoogleOAuth().exchange(args)).rejects.toMatchObject({ kind: "misconfigured" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })));
    await expect(new FetchGoogleOAuth().exchange(args)).rejects.toMatchObject({ kind: "rejected" });
  });

  it("구글이 거절하면 rejected, 닿지 않으면 unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 })));
    await expect(new FetchGoogleOAuth().exchange(args)).rejects.toMatchObject({ kind: "rejected" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("net"))));
    await expect(new FetchGoogleOAuth().exchange(args)).rejects.toBeInstanceOf(GoogleOAuthError);
  });
});
