import type { ExpoConfig } from "expo/config";
import { IOSConfig, withInfoPlist } from "expo/config-plugins";

// Expo 설정 로더는 이 파일의 상대 import를 못 읽는다. lib/google-client.ts의 googleReversedClientId와 같은 규칙이라 여기에 둔다 (lib/google-client.test.ts가 둘이 같은지 본다).
export function reversedClientId(clientId: string | undefined): string | undefined {
  const id = clientId?.trim() ?? "";
  const suffix = ".apps.googleusercontent.com";
  if (!id.endsWith(suffix) || id.length === suffix.length) return undefined;
  return "com.googleusercontent.apps." + id.slice(0, -suffix.length);
}


/**
 * app.json 위에 빌드 때(prebuild) 환경 변수로 정해지는 값만 얹는다. 비밀 없음, 클라이언트 ID는 공개값이다.
 * 구글 설치형(iOS) 클라이언트는 되돌아오는 주소가 `com.googleusercontent.apps.<id>:/oauthredirect`라서
 * 그 스킴을 iOS Info.plist에만 더한다 (withInfoPlist + Scheme.appendScheme). 최상위 `scheme`은 그대로 둔다:
 * 배열로 넣으면 안드로이드 intent-filter에도 등록되고, `ios.infoPlist.CFBundleURLTypes`를 직접 쓰면 Expo가
 * 최상위 scheme 처리를 건너뛰어 yongi 스킴이 빠진다. 플러그인은 withScheme 뒤에 덧붙는다.
 * ID가 비었거나 모양이 다르면 더하지 않는다 (앱은 그대로 빌드되고 "연결"만 실패 길로 간다).
 */
export type WithMods = ExpoConfig & { mods?: { ios?: { infoPlist?: unknown } } };

export default ({ config }: { config: ExpoConfig }): WithMods => {
  const reversed = reversedClientId(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  if (reversed === undefined) return config;
  return withInfoPlist(config, (c) => {
    c.modResults = IOSConfig.Scheme.appendScheme(reversed, c.modResults); // 새 객체를 돌려준다
    return c;
  });
};
