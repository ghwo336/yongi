import appConfig, { reversedClientId } from "../app.config";
import { GOOGLE_CALENDAR_SCOPES, googleRedirectUri, googleReversedClientId } from "./google-client";

const ID = "1234567890-abcdef.apps.googleusercontent.com";

describe("구글 설치형 클라이언트 값", () => {
  it("클라이언트 ID를 뒤집어 스킴과 리디렉트 주소를 만든다", () => {
    expect(googleReversedClientId(ID)).toBe("com.googleusercontent.apps.1234567890-abcdef");
    expect(googleRedirectUri(ID)).toBe("com.googleusercontent.apps.1234567890-abcdef:/oauthredirect");
  });

  it("비었거나 모양이 다르면 없다", () => {
    for (const bad of [undefined, "", "  ", "abc", ".apps.googleusercontent.com", "x.example.com"]) {
      expect(googleReversedClientId(bad)).toBeUndefined();
      expect(googleRedirectUri(bad)).toBeUndefined();
    }
  });

  it("범위는 일정 읽기 전용 하나뿐 (쓰기 범위 없음)", () => {
    expect(GOOGLE_CALENDAR_SCOPES).toEqual(["https://www.googleapis.com/auth/calendar.events.readonly"]);
  });

  it("app.config.ts의 규칙이 이 파일과 같다", () => {
    for (const value of [ID, undefined, "", "abc", ".apps.googleusercontent.com"]) expect(reversedClientId(value)).toBe(googleReversedClientId(value));
  });
});

describe("app.config.ts (prebuild 때 iOS URL 스킴)", () => {
  const base = { name: "yongi", slug: "yongi", scheme: "yongi" };
  const saved = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  afterEach(() => {
    if (saved === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    else process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = saved;
  });

  it("ID가 없거나 비었거나 공백이거나 모양이 다르면 설정을 그대로 둔다", () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    expect(appConfig({ config: base })).toEqual(base);
    for (const bad of ["", "  ", "abc"]) {
      process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = bad;
      expect(appConfig({ config: base })).toEqual(base);
    }
  });

  it("ID가 있으면 뒤집은 스킴을 iOS infoPlist에만 더하고 최상위 scheme은 문자열 그대로", () => {
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = ID;
    const out = appConfig({ config: { ...base, ios: { bundleIdentifier: "com.hojae.yongi.dev" } } });
    expect(out.scheme).toBe("yongi");
    expect(out.ios?.bundleIdentifier).toBe("com.hojae.yongi.dev");
    expect(out.ios?.infoPlist?.CFBundleURLTypes).toEqual([{ CFBundleURLSchemes: ["com.googleusercontent.apps.1234567890-abcdef"] }]);
    expect(out.android).toBeUndefined();
  });
});
