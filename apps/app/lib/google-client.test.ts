import type { WithMods } from "../app.config";
import { IOSConfig } from "expo/config-plugins";
import appConfig, { reversedClientId } from "../app.config";
import { GOOGLE_CALENDAR_SCOPES, GOOGLE_CALENDAR_WRITE_SCOPES, googleRedirectUri, googleReversedClientId } from "./google-client";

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

  it("처음 연결 범위는 일정 읽기 전용 하나뿐, 더 받는 범위는 calendar.events 하나뿐", () => {
    expect(GOOGLE_CALENDAR_SCOPES).toEqual(["https://www.googleapis.com/auth/calendar.events.readonly"]);
    expect(GOOGLE_CALENDAR_WRITE_SCOPES).toEqual(["https://www.googleapis.com/auth/calendar.events"]);
  });

  it("app.config.ts의 규칙이 이 파일과 같다", () => {
    for (const value of [ID, undefined, "", "abc", ".apps.googleusercontent.com"]) expect(reversedClientId(value)).toBe(googleReversedClientId(value));
  });
});

describe("app.config.ts (prebuild 때 iOS URL 스킴)", () => {
  const base = { name: "yongi", slug: "yongi", scheme: "yongi", ios: { bundleIdentifier: "com.hojae.yongi.dev" } };
  const saved = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  afterEach(() => {
    if (saved === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    else process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = saved;
  });

  /** Expo가 withScheme로 만든 Info.plist(최상위 scheme과 번들 ID)에 우리 플러그인이 덧붙은 결과의 스킴들 */
  const schemesAfterPrebuild = async (config: WithMods): Promise<string[]> => {
    const plist = IOSConfig.Scheme.setScheme(config, {}); // withScheme가 먼저 한 일 (우리 플러그인은 그 뒤에 돈다)
    const mod = config.mods?.ios?.infoPlist as unknown as ((c: object) => Promise<{ modResults: { CFBundleURLTypes?: { CFBundleURLSchemes: string[] }[] } }>) | undefined;
    if (mod === undefined) return (plist.CFBundleURLTypes as { CFBundleURLSchemes: string[] }[]).flatMap((t) => t.CFBundleURLSchemes);
    const out = await mod({ ...config, modResults: plist, modRequest: { nextMod: async (r: object) => r, platformProjectRoot: "", projectRoot: "", modName: "infoPlist", platform: "ios" } });
    return (out.modResults.CFBundleURLTypes ?? []).flatMap((t) => t.CFBundleURLSchemes);
  };

  it("ID가 없거나 비었거나 공백이거나 모양이 다르면 플러그인을 걸지 않는다 (구글 스킴 없음)", async () => {
    for (const bad of [undefined, "", "  ", "abc"]) {
      if (bad === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
      else process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = bad;
      const out = appConfig({ config: base });
      expect(out).toEqual(base);
      expect(out.mods).toBeUndefined();
      expect((await schemesAfterPrebuild(out)).filter((s) => s.startsWith("com.googleusercontent"))).toEqual([]);
    }
  });

  it("ID가 있으면 yongi, 번들 ID, 구글 뒤집은 스킴이 모두 Info.plist에 있고 최상위 scheme은 문자열 그대로", async () => {
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = ID;
    const out = appConfig({ config: base });
    expect(out.scheme).toBe("yongi");
    expect(out.ios?.infoPlist).toBeUndefined(); // 직접 쓰면 Expo가 scheme 처리를 건너뛴다
    expect(out.android).toBeUndefined();
    const schemes = await schemesAfterPrebuild(out);
    expect(schemes).toEqual(expect.arrayContaining(["yongi", "com.hojae.yongi.dev", "com.googleusercontent.apps.1234567890-abcdef"]));
  });
});
