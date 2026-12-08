import { Platform } from "react-native";
import type { AuthRequest } from "expo-auth-session";
import { GoogleAuthUnavailableError, createGoogleAuth } from "./google-auth";

const ID = "1234567890-abcdef.apps.googleusercontent.com";
const REDIRECT = "com.googleusercontent.apps.1234567890-abcdef:/oauthredirect";

/** 창을 가짜로: 검증값을 채우고(진짜는 창을 열 때 만든다) 결과를 돌려준다. 네트워크 없음. */
const fakePrompt = (result: unknown, seen: AuthRequest[] = []) =>
  jest.fn(async (request: AuthRequest) => {
    seen.push(request);
    request.codeVerifier = "verifier-1";
    return result as never;
  });

describe("기기 구글 로그인 (PKCE 인가 코드)", () => {
  it("설정이 없으면 창을 열지 않고 던진다", async () => {
    const prompt = fakePrompt({ type: "success", params: { code: "c" } });
    await expect(createGoogleAuth(undefined, prompt).authorize()).rejects.toBeInstanceOf(GoogleAuthUnavailableError);
    await expect(createGoogleAuth("모양이 다름", prompt).authorize()).rejects.toBeInstanceOf(GoogleAuthUnavailableError);
    expect(prompt).not.toHaveBeenCalled();
  });

  it("코드, 검증값, 리디렉트 주소를 돌려준다. 읽기 전용 범위와 S256 PKCE만 요청한다", async () => {
    const seen: AuthRequest[] = [];
    const out = await createGoogleAuth(ID, fakePrompt({ type: "success", params: { code: "auth-code" } }, seen)).authorize();
    expect(out).toEqual({ code: "auth-code", codeVerifier: "verifier-1", redirectUri: REDIRECT });
    const request = seen[0];
    expect(request?.clientId).toBe(ID);
    expect(request?.redirectUri).toBe(REDIRECT);
    expect(request?.scopes).toEqual(["https://www.googleapis.com/auth/calendar.events.readonly"]);
    expect(request?.usePKCE).toBe(true);
    expect(request?.codeChallengeMethod).toBe("S256");
    expect(request?.responseType).toBe("code");
    expect(request?.clientSecret).toBeUndefined();
  });

  it("권한 더 주기(read_write)는 calendar.events 하나만 더 요청하고 이미 받은 범위는 그대로 둔다 (증분 동의)", async () => {
    const seen: AuthRequest[] = [];
    const out = await createGoogleAuth(ID, fakePrompt({ type: "success", params: { code: "more" } }, seen)).authorize("read_write");
    expect(out).toEqual({ code: "more", codeVerifier: "verifier-1", redirectUri: REDIRECT });
    expect(seen[0]?.scopes).toEqual(["https://www.googleapis.com/auth/calendar.events"]);
    expect(seen[0]?.extraParams).toMatchObject({ include_granted_scopes: "true", access_type: "offline" });
    // 읽기 연결은 쓰기 범위를 요청하지 않는다. 다만 이미 받은 범위는 그대로 둔다 (쓰기 범위가 조용히 빠지지 않게)
    const readSeen: AuthRequest[] = [];
    await createGoogleAuth(ID, fakePrompt({ type: "success", params: { code: "c" } }, readSeen)).authorize();
    expect(readSeen[0]?.scopes).not.toContain("https://www.googleapis.com/auth/calendar.events");
    expect(readSeen[0]?.extraParams).toMatchObject({ include_granted_scopes: "true", access_type: "offline" });
  });

  it("창을 닫으면 null", async () => {
    for (const type of ["cancel", "dismiss"]) expect(await createGoogleAuth(ID, fakePrompt({ type })).authorize()).toBeNull();
  });

  it("오류나 코드 없는 성공은 던진다", async () => {
    await expect(createGoogleAuth(ID, fakePrompt({ type: "error", params: {}, errorCode: "x", authentication: null })).authorize()).rejects.toThrow();
    await expect(createGoogleAuth(ID, fakePrompt({ type: "success", params: {} })).authorize()).rejects.toThrow();
  });

  it("결과가 error이면 코드가 params에 있어도 던지고 null이 아니다 (서버를 부르지 않는다)", async () => {
    await expect(createGoogleAuth(ID, fakePrompt({ type: "error", params: { code: "c" }, errorCode: "x", authentication: null })).authorize()).rejects.toThrow();
  });

  it("iOS가 아니면 창을 열지 않고 던진다 (안드로이드는 아직 없다)", async () => {
    const prompt = fakePrompt({ type: "success", params: { code: "c" } });
    const before = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    try {
      await expect(createGoogleAuth(ID, prompt).authorize()).rejects.toBeInstanceOf(GoogleAuthUnavailableError);
    } finally {
      Object.defineProperty(Platform, "OS", { value: before, configurable: true });
    }
    expect(prompt).not.toHaveBeenCalled();
  });
});
