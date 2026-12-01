/**
 * 앱 환경 설정. 공개값만 (EXPO_PUBLIC_*, 비밀 금지, CLAUDE.md 5). 이름의 원본은 apps/app/.env.example.
 * 체인 값(체인 ID, RPC, 주소)은 여기도 .env도 아니고 packages/shared/src/config에만 있다 (CLAUDE.md 10).
 */
export type AppConfig = {
  apiUrl: string;
  pouchi: { apiUrl: string; tenantId: string; returnUrl: string };
};

const NAMES = [
  "EXPO_PUBLIC_API_URL",
  "EXPO_PUBLIC_POUCHI_API_URL",
  "EXPO_PUBLIC_POUCHI_TENANT_ID",
  "EXPO_PUBLIC_POUCHI_RETURN_URL",
] as const;
export type AppEnvName = (typeof NAMES)[number];
export type AppEnv = Partial<Record<AppEnvName, string | undefined>>;

export class ConfigError extends Error {
  readonly missing: AppEnvName[];
  constructor(missing: AppEnvName[]) {
    super("앱 설정 값이 비어 있다: " + missing.join(", "));
    this.name = "ConfigError";
    this.missing = missing;
  }
}

/** 비면 이름을 말하고 멈춘다 (.env.example 머리말). */
export function readAppConfig(env: AppEnv): AppConfig {
  const missing = NAMES.filter((name) => !env[name]);
  if (missing.length > 0) throw new ConfigError(missing);
  return {
    apiUrl: (env.EXPO_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    pouchi: {
      apiUrl: env.EXPO_PUBLIC_POUCHI_API_URL ?? "",
      tenantId: env.EXPO_PUBLIC_POUCHI_TENANT_ID ?? "",
      returnUrl: env.EXPO_PUBLIC_POUCHI_RETURN_URL ?? "",
    },
  };
}

/** Expo는 `process.env.EXPO_PUBLIC_X`를 글자 그대로 쓴 곳만 번들에 넣는다. 그래서 하나씩 적는다. */
export function readAppConfigFromBundle(): AppConfig {
  return readAppConfig({
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_POUCHI_API_URL: process.env.EXPO_PUBLIC_POUCHI_API_URL,
    EXPO_PUBLIC_POUCHI_TENANT_ID: process.env.EXPO_PUBLIC_POUCHI_TENANT_ID,
    EXPO_PUBLIC_POUCHI_RETURN_URL: process.env.EXPO_PUBLIC_POUCHI_RETURN_URL,
  });
}
