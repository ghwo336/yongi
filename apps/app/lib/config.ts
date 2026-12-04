/**
 * 앱 환경 설정. 공개값만 (EXPO_PUBLIC_*, 비밀 금지, CLAUDE.md 5). 이름의 원본은 apps/app/.env.example.
 * 체인 값(체인 ID, RPC, 주소)은 여기도 .env도 아니고 packages/shared/src/config에만 있다 (CLAUDE.md 10).
 */
export type AppConfig = {
  apiUrl: string;
  pouchi: { apiUrl: string; tenantId: string; returnUrl: string };
  /** 개발 목 모드: 파우치 네이티브 대신 목 구현을 끼운다. 개발 빌드(__DEV__)에서만 켤 수 있다. */
  pouchiMock: boolean;
  /** 구글 설치형(iOS) OAuth 클라이언트 ID (공개값, [선택]). 없으면 구글 연결은 실패 길로 간다. */
  googleIosClientId?: string;
  /** 마루 KYC 서버 주소 (공개값, [선택]). 비면 본인 인증은 진행하지 않는다 (닫힌 쪽, Y-29). */
  marooKycUrl?: string;
};

const NAMES = [
  "EXPO_PUBLIC_API_URL",
  "EXPO_PUBLIC_POUCHI_API_URL",
  "EXPO_PUBLIC_POUCHI_TENANT_ID",
  "EXPO_PUBLIC_POUCHI_RETURN_URL",
] as const;
const MOCK_NAME = "EXPO_PUBLIC_POUCHI_MOCK";
const GOOGLE_IOS_NAME = "EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID";
const KYC_NAME = "EXPO_PUBLIC_MAROO_KYC_URL";
export type AppEnvName = (typeof NAMES)[number];
export type AppEnv = Partial<Record<AppEnvName | typeof MOCK_NAME | typeof GOOGLE_IOS_NAME | typeof KYC_NAME, string | undefined>>;

export class ConfigError extends Error {
  readonly missing: AppEnvName[];
  constructor(missing: AppEnvName[]) {
    super("앱 설정 값이 비어 있다: " + missing.join(", "));
    this.name = "ConfigError";
    this.missing = missing;
  }
}

/** 개발 목 모드를 개발 빌드가 아닌 곳에서 켜려 했다. */
export class MockModeRefusedError extends Error {
  constructor() {
    super(MOCK_NAME + "는 개발 빌드에서만 켤 수 있다");
    this.name = "MockModeRefusedError";
  }
}

/** 비면 이름을 말하고 멈춘다 (.env.example 머리말). `dev`는 개발 빌드 여부 (기본 __DEV__). */
export function readAppConfig(env: AppEnv, dev: boolean = __DEV__): AppConfig {
  const missing = NAMES.filter((name) => !env[name]);
  if (missing.length > 0) throw new ConfigError(missing);
  const wantsMock = env[MOCK_NAME] === "1";
  if (wantsMock && !dev) throw new MockModeRefusedError();
  const googleIosClientId = env[GOOGLE_IOS_NAME]?.trim();
  const marooKycUrl = env[KYC_NAME]?.trim().replace(/\/+$/, "");
  return {
    pouchiMock: wantsMock,
    ...(marooKycUrl === undefined || marooKycUrl === "" ? {} : { marooKycUrl }),
    ...(googleIosClientId === undefined || googleIosClientId === "" ? {} : { googleIosClientId }),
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
    EXPO_PUBLIC_POUCHI_MOCK: process.env.EXPO_PUBLIC_POUCHI_MOCK,
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    EXPO_PUBLIC_MAROO_KYC_URL: process.env.EXPO_PUBLIC_MAROO_KYC_URL,
  });
}
