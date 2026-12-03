import type { ExpoConfig } from "expo/config";

/**
 * app.json 위에 빌드 때(prebuild) 환경 변수로 정해지는 값만 얹는다. 비밀 없음, 클라이언트 ID는 공개값이다.
 * 구글 설치형(iOS) 클라이언트는 되돌아오는 주소가 `com.googleusercontent.apps.<id>:/oauthredirect`라서
 * 그 스킴을 앱 URL 스킴에 더해야 한다. ID가 비었거나 모양이 다르면 더하지 않는다 (앱은 그대로 빌드되고 "연결"만 실패 길로 간다).
 */
// Expo 설정 로더는 이 파일의 상대 import를 못 읽는다. lib/google-client.ts의 googleReversedClientId와 같은 규칙이라 여기에 둔다 (app.config.test.ts가 둘이 같은지 본다).
export function reversedClientId(clientId: string | undefined): string | undefined {
  const id = clientId?.trim() ?? "";
  const suffix = ".apps.googleusercontent.com";
  if (!id.endsWith(suffix) || id.length === suffix.length) return undefined;
  return "com.googleusercontent.apps." + id.slice(0, -suffix.length);
}

export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  const reversed = reversedClientId(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  if (reversed === undefined) return config;
  const existing = config.scheme === undefined ? [] : Array.isArray(config.scheme) ? config.scheme : [config.scheme];
  return { ...config, scheme: [...existing, reversed] };
};
