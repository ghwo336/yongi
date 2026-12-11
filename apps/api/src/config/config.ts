import { getChainConfig } from "@yongi/shared";
import { DatabaseEnvSchema, EnvSchema, MockShopKeysSchema } from "./env";
import type { LlmProviderName, ReasoningEffort } from "./env";

/** 파우치 설정. beta8이면 tenantId, appKey, apiUrl, appId, appOrigin이 있다 (env 스키마가 보장). appKey는 로그에 찍지 않는다. */
export type PouchiConfig = {
  adapter: "beta8" | "mock";
  tenantId?: string;
  appKey?: string;
  apiUrl?: string;
  appId?: string;
  appOrigin?: string;
  appName?: string;
  bridgeIssuer?: string;
  environment?: string;
};

/** 서버가 읽는 설정. process.env는 이 파일(과 main.ts)만 읽는다. */
export type AppConfig = {
  databaseUrl: string;
  sessionSecret: string;
  phoneEncKey: string;
  llm: { provider: LlmProviderName; apiKey?: string; model?: string; reasoningEffort: ReasoningEffort; maxOutputTokens: number; historyTurns: number };
  agent: { cardCooldownSec: number; maxToolCalls: number };
  pouchi: PouchiConfig;
  bridge: { sharedSecret?: string; url?: string };
  /** 목 가게 정산 EOA 키 (테스트넷 전용). 없으면 목 환불을 거절한다. */
  mockShopKeys?: Record<string, string>;
  adminApiKey?: string;
  /**
   * 구글 OAuth 클라이언트 (클라이언트 ID와 토큰 키가 있을 때만 있다). 없으면 구글 연결은 설정 없음으로 거절한다.
   * 설치형(iOS) 클라이언트는 시크릿이 없다: `clientSecret`은 있을 때만 토큰 교환에 보낸다. 시크릿은 서버에만 둔다.
   */
  google?: { clientId: string; clientSecret?: string; tokenKey: string };
  /** 중고 사진 저장소(S3 호환). 넷이 다 있을 때만 있다. 없으면 사진 올리기는 설정 없음으로 거절한다. */
  photoStore?: { endpoint: string; bucket: string; accessKey: string; secretKey: string };
  /** 중고 에스크로 운영자 서명 키 (테스트넷 전용, Y-17). 값은 로그, DB, 응답에 쓰지 않는다. 없으면 에스크로 상태 바꾸기는 설정 없음으로 거절한다. */
  escrowOperatorKey?: string;
  expoAccessToken?: string;
  /** 용이 소개 영상 MP4 절대 경로 (INTRO_VIDEO_FILE, DR-113). 없으면 소개 영상 경로는 404. */
  introVideoFile?: string;
  /** true면 jobs 작업자로만 뜬다 (WORKER=1). */
  worker: boolean;
  /** 개발 전용 데모 상대 구동기를 켠다 (DEMO_PEERS=1, 개발 서버에서만). 시험은 켜는 시험만 true로 둔다. */
  demoPeers: boolean;
};

export const APP_CONFIG = "APP_CONFIG";

/** 필수 변수가 비었거나 허용 값 밖일 때. 메시지에 변수 이름이 들어 있다. */
export class ConfigError extends Error {
  readonly names: string[];
  constructor(names: string[], message: string) {
    super(message);
    this.name = "ConfigError";
    this.names = names;
  }
}

/** 목 가게 키는 테스트넷에서만 (Y-21). 메인넷 설정에서 키가 있으면 뜨지 않는다. 프로필은 shared config가 정한다. */
export function assertMockKeysAllowed(hasKeys: boolean, profile: string): void {
  if (hasKeys && profile !== "testnet") throw new ConfigError(["MOCK_SHOP_KEYS"], "MOCK_SHOP_KEYS는 테스트넷에서만 쓴다 (메인넷 설정에서는 서버가 뜨지 않는다, Y-21)");
}

/** 에스크로 운영자 키는 테스트넷에서만 (Y-17). 메인넷 설정에서 키가 있으면 서버가 뜨지 않는다 (다중서명으로 옮기기 전, Q-47). */
export function assertEscrowKeyAllowed(hasKey: boolean, profile: string): void {
  if (hasKey && profile !== "testnet") throw new ConfigError(["ESCROW_OPERATOR_PRIVATE_KEY"], "에스크로 운영자 키는 테스트넷에서만 쓴다 (메인넷 설정에서는 서버가 뜨지 않는다, Y-17)"); // verify-allow: R2 에스크로 운영자 키 이름
}

/** DATABASE_URL이 이 컴퓨터의 DB(127.0.0.1, localhost, ::1)를 가리키나. 데모 상대는 로컬 개발 DB에서만 돈다. */
export function isLocalDatabaseUrl(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    // pg는 쿼리의 host, hostaddr가 있으면 주소의 호스트 대신 그것으로 연결한다: 있으면 로컬로 보지 않는다
    if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) return false;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * 데모 상대 구동기 스위치 (개발 전용): DEMO_PEERS=1이고, 운영이 아니고, 테스트넷 설정이고, DATABASE_URL이 이 컴퓨터의 DB일 때만 켠다.
 * NODE_ENV는 이 저장소 어디에서도 정하지 않으므로 그것만 믿지 않는다: 원격 DB를 가리키면 켜 달라는 값이 있는 것 자체를 설정 오류로 본다.
 * 하나라도 어긋난 채 켜 달라고 하면 서버가 뜨지 않는다 (조용히 끄지 않는다: 운영 환경에 이 값이 들어간 실수를 드러낸다).
 */
export function resolveDemoPeers(flag: boolean, nodeEnv: string | undefined, profile: string, databaseUrl: string): boolean {
  if (!flag) return false;
  if (nodeEnv === "production") throw new ConfigError(["DEMO_PEERS"], "DEMO_PEERS는 개발에서만 켠다 (NODE_ENV=production이면 서버가 뜨지 않는다)");
  if (profile !== "testnet") throw new ConfigError(["DEMO_PEERS"], "DEMO_PEERS는 테스트넷 설정에서만 켠다 (메인넷 설정에서는 서버가 뜨지 않는다)");
  if (!isLocalDatabaseUrl(databaseUrl)) throw new ConfigError(["DEMO_PEERS"], "DEMO_PEERS는 이 컴퓨터의 DB(127.0.0.1, localhost)에서만 켠다 (DATABASE_URL이 원격이면 서버가 뜨지 않는다)");
  return true;
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => String(i.path[0] ?? "?") + ": " + i.message);
    const names = Array.from(new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?"))));
    throw new ConfigError(names, "환경 변수 오류 (apps/api/.env.example 참고)\n" + lines.join("\n"));
  }
  const e = parsed.data;
  assertMockKeysAllowed(e.MOCK_SHOP_KEYS !== undefined, getChainConfig().profile);
  assertEscrowKeyAllowed(e.ESCROW_OPERATOR_PRIVATE_KEY !== undefined, getChainConfig().profile); // verify-allow: R2 에스크로 운영자 키 이름
  return {
    databaseUrl: e.DATABASE_URL,
    sessionSecret: e.SESSION_SECRET,
    phoneEncKey: e.PHONE_ENC_KEY,
    llm: { provider: e.LLM_PROVIDER, apiKey: e.LLM_API_KEY, model: e.LLM_MODEL, reasoningEffort: e.LLM_REASONING_EFFORT, maxOutputTokens: e.LLM_MAX_OUTPUT_TOKENS, historyTurns: e.LLM_HISTORY_TURNS },
    agent: { cardCooldownSec: e.AGENT_CARD_COOLDOWN_SEC, maxToolCalls: e.AGENT_MAX_TOOL_CALLS },
    pouchi: {
      adapter: e.POUCHI_ADAPTER,
      tenantId: e.POUCHI_TENANT_ID,
      appKey: e.POUCHI_APP_KEY,
      apiUrl: e.POUCHI_API_URL,
      appId: e.POUCHI_APP_ID,
      appOrigin: e.POUCHI_APP_ORIGIN,
      appName: e.POUCHI_APP_NAME,
      bridgeIssuer: e.POUCHI_BRIDGE_ISSUER,
      environment: e.POUCHI_ENVIRONMENT,
    },
    bridge: { sharedSecret: e.BRIDGE_SHARED_SECRET, url: e.CALL_BRIDGE_URL },
    ...(e.MOCK_SHOP_KEYS === undefined ? {} : { mockShopKeys: MockShopKeysSchema.parse(JSON.parse(e.MOCK_SHOP_KEYS)) as Record<string, string> }),
    adminApiKey: e.ADMIN_API_KEY,
    ...(e.GOOGLE_OAUTH_CLIENT_ID === undefined || e.CONNECTION_TOKEN_KEY === undefined
      ? {}
      : {
          google: {
            clientId: e.GOOGLE_OAUTH_CLIENT_ID,
            ...(e.GOOGLE_OAUTH_CLIENT_SECRET === undefined ? {} : { clientSecret: e.GOOGLE_OAUTH_CLIENT_SECRET }),
            tokenKey: e.CONNECTION_TOKEN_KEY,
          },
        }),
    ...(e.PHOTO_STORE_ENDPOINT === undefined || e.PHOTO_STORE_BUCKET === undefined || e.PHOTO_STORE_ACCESS_KEY === undefined || e.PHOTO_STORE_SECRET_KEY === undefined
      ? {}
      : { photoStore: { endpoint: e.PHOTO_STORE_ENDPOINT, bucket: e.PHOTO_STORE_BUCKET, accessKey: e.PHOTO_STORE_ACCESS_KEY, secretKey: e.PHOTO_STORE_SECRET_KEY } }),
    ...(e.ESCROW_OPERATOR_PRIVATE_KEY === undefined ? {} : { escrowOperatorKey: e.ESCROW_OPERATOR_PRIVATE_KEY }), // verify-allow: R2 에스크로 운영자 키 이름
    expoAccessToken: e.EXPO_ACCESS_TOKEN,
    ...(e.INTRO_VIDEO_FILE === undefined ? {} : { introVideoFile: e.INTRO_VIDEO_FILE }),
    worker: e.WORKER === "1",
    demoPeers: resolveDemoPeers(e.DEMO_PEERS === "1", env["NODE_ENV"], getChainConfig().profile, e.DATABASE_URL),
  };
}

/** `pnpm db:migrate`처럼 DATABASE_URL 하나만 필요한 명령용. 비면 이름을 말한다. */
export function loadDatabaseUrl(env: Record<string, string | undefined>): string {
  const parsed = DatabaseEnvSchema.safeParse(env);
  if (!parsed.success) throw new ConfigError(["DATABASE_URL"], "환경 변수 오류\nDATABASE_URL: 필수 값이 비어 있다");
  return parsed.data.DATABASE_URL;
}
