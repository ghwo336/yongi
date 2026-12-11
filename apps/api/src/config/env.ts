import { isAbsolute } from "node:path";
import { z } from "zod";

/**
 * 환경 변수 이름의 원본은 apps/api/.env.example (+ pouchi.env.example)이다. 이 스키마는 그 이름을 검증한다.
 * [필수]는 비면 뜨지 않고, [조건 필수]는 조건일 때만, [선택]은 비어도 뜬다 (기능을 부를 때 설정 없음 오류).
 * 값이 정해진 변수(LLM_PROVIDER, POUCHI_ADAPTER, WORKER)는 허용 값 밖이면 뜨지 않는다.
 */
export const LLM_PROVIDERS = ["recorded", "openai"] as const;
export type LlmProviderName = (typeof LLM_PROVIDERS)[number];
export const REASONING_EFFORTS = ["omit", "none", "low", "medium", "high"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];
export const POUCHI_ADAPTERS = ["beta8", "mock"] as const;

/** 빈 문자열은 없는 값으로 본다 (예시 파일은 이름만 있고 값이 비어 있다). */
const blank = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().optional());
/** 양의 정수 (비우면 기본값). 정수가 아니거나 0 이하나 상한 넘으면 뜨지 않는다. */
const positiveInt = (name: string, fallback: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .regex(/^[1-9][0-9]*$/, { error: name + "은 양의 정수여야 한다 (비우면 " + fallback + ")" })
      .transform(Number)
      .refine((n) => n <= max, { error: name + "은 " + max + " 이하여야 한다" })
      .optional()
      .transform((n) => n ?? fallback),
  );
const required = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string({ error: "필수 값이 비어 있다" }),
);

/** MOCK_SHOP_KEYS: 목 서비스 id -> 키. 값은 검사만 하고 오류 글에 넣지 않는다. */
export const MockShopKeysSchema = z.partialRecord(z.enum(["order-mock", "reservation-mock", "subscription-mock", "transport-mock"]), z.string().regex(/^0x[0-9a-fA-F]{64}$/));

const shape = {
    DATABASE_URL: required,
    SESSION_SECRET: required,
    PHONE_ENC_KEY: required,
    LLM_PROVIDER: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.enum(LLM_PROVIDERS, { error: "허용 값 밖이거나 비어 있다 (허용: " + LLM_PROVIDERS.join(", ") + ")" }),
    ),
    POUCHI_ADAPTER: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.enum(POUCHI_ADAPTERS, { error: "허용 값 밖이거나 비어 있다 (허용: " + POUCHI_ADAPTERS.join(", ") + ")" }),
    ),
    LLM_API_KEY: blank,
    LLM_MODEL: blank,
    /** [선택] 모델 답 하나의 글 길이 상한 (토큰). 비면 400. */
    LLM_MAX_OUTPUT_TOKENS: positiveInt("LLM_MAX_OUTPUT_TOKENS", 400, 32000),
    /** [선택] 모델에 넘기는 최근 대화 턴 수 (사용자 말과 용이 말, 카드 제외). 비면 20. */
    LLM_HISTORY_TURNS: positiveInt("LLM_HISTORY_TURNS", 20, 100),
    /** [선택] 비면 low. 허용 값 밖이면 뜨지 않는다. */
    LLM_REASONING_EFFORT: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.enum(REASONING_EFFORTS, { error: "허용 값 밖이다 (허용: " + REASONING_EFFORTS.join(", ") + ", 비우면 low)" }).default("low"),
    ),
    /** [선택] 목 가게 정산 EOA 키 (테스트넷 전용, 우리 테스트 가게 키, 사용자 키 아님). JSON {"order-mock":"0x...", ...}. 비면 목 환불은 설정 없음 오류로 거절한다 (mock-services.md). */
    MOCK_SHOP_KEYS: blank,
    /** [선택] 같은 서비스의 결제 카드를 이 초 안에 또 만들지 않는다. 비면 30. */
    AGENT_CARD_COOLDOWN_SEC: positiveInt("AGENT_CARD_COOLDOWN_SEC", 30, 3600),
    /** [선택] 한 메시지에 부를 수 있는 도구 수. 비면 10. */
    AGENT_MAX_TOOL_CALLS: positiveInt("AGENT_MAX_TOOL_CALLS", 10, 30),
    BRIDGE_SHARED_SECRET: blank,
    GOOGLE_OAUTH_CLIENT_SECRET: blank,
    GOOGLE_OAUTH_CLIENT_ID: blank,
    /** [선택] 연결 토큰 암호화 키. 있으면 32자 이상 (짧은 키는 뜨지 않는다). */
    CONNECTION_TOKEN_KEY: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().min(32, { error: "32자 이상이어야 한다" }).optional(),
    ),
    TRANSPORT_TIMETABLE_API_KEY: blank,
    EXPO_ACCESS_TOKEN: blank,
    ADMIN_API_KEY: blank,
    CALL_BRIDGE_URL: blank,
    PHOTO_STORE_ENDPOINT: blank,
    PHOTO_STORE_BUCKET: blank,
    PHOTO_STORE_ACCESS_KEY: blank,
    PHOTO_STORE_SECRET_KEY: blank,
    /** [선택] 용이 소개 영상 MP4의 이 컴퓨터 안 절대 경로 (DR-113). 비면 소개 영상 경로는 404. 상대 경로면 뜨지 않는다. */
    INTRO_VIDEO_FILE: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().refine((v) => isAbsolute(v), { error: "절대 경로여야 한다" }).optional(),
    ),
    /** [조건 필수] 중고 거래(단계 7)를 켤 때. apps/api/escrow.env.example (.env.escrow). 테스트넷 전용 새 키 (Y-17). */
    ESCROW_OPERATOR_PRIVATE_KEY: blank, // verify-allow: R2 중고 에스크로 운영자 키의 환경 변수 이름 (Y-17, 이 이름은 이 파일과 config 둘뿐)
    /** apps/api/pouchi.env.example (.env.pouchi). POUCHI_ADAPTER=beta8일 때만 필수. */
    POUCHI_TENANT_ID: blank,
    POUCHI_APP_KEY: blank,
    /** 파우치 API 주소 (리다이렉트 없는 최종 https 주소, 경로 없음). POUCHI_ADAPTER=beta8일 때만 필수. */
    POUCHI_API_URL: blank,
    /** 콘솔에 등록한 앱 ID (iOS 번들 ID, Android 패키지 이름). POUCHI_ADAPTER=beta8일 때만 필수. */
    POUCHI_APP_ID: blank,
    /** 서명 요청에 붙는 앱 출처 (복귀 URL과 같은 https 출처). POUCHI_ADAPTER=beta8일 때만 필수. */
    POUCHI_APP_ORIGIN: blank,
    /** [선택] 서명 카드에 보이는 앱 이름. 비면 "용이". */
    POUCHI_APP_NAME: blank,
    /** [선택] 브리지 결과 발급자. 비면 POUCHI_API_URL의 출처. */
    POUCHI_BRIDGE_ISSUER: blank,
    /** [선택] 파우치 환경 이름. 비면 sandbox. 키가 다른 환경이면 서버 클라이언트가 연결을 거부한다. */
    POUCHI_ENVIRONMENT: blank,
    /** [선택] 개발 전용 데모 상대 구동기 (DemoPeersDriver). 1만 허용. NODE_ENV=production이거나 메인넷 설정이면 서버가 뜨지 않는다 (config.ts resolveDemoPeers). */
    DEMO_PEERS: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.enum(["1"], { error: "비우거나 1만 허용" }).optional(),
    ),
    WORKER: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.enum(["1"], { error: "비우거나 1만 허용" }).optional(),
    ),
};

/** 스키마가 아는 환경 변수 이름. 예시 파일의 이름과 맞는지 시험이 본다. */
export const ENV_NAMES: readonly string[] = Object.keys(shape);

export const EnvSchema = z
  .object(shape)
  .superRefine((env, ctx) => {
    const need = (name: keyof typeof env, why: string): void => {
      if (env[name] === undefined) ctx.addIssue({ code: "custom", path: [name], message: "필수 값이 비어 있다 (" + why + ")" });
    };
    if (env.LLM_PROVIDER !== "recorded") {
      need("LLM_API_KEY", "LLM_PROVIDER가 recorded가 아닐 때");
      need("LLM_MODEL", "LLM_PROVIDER가 recorded가 아닐 때");
    }
    if (env.MOCK_SHOP_KEYS !== undefined) {
      const parsed = MockShopKeysSchema.safeParse((() => { try { return JSON.parse(env.MOCK_SHOP_KEYS) as unknown; } catch { return null; } })());
      if (!parsed.success) ctx.addIssue({ code: "custom", path: ["MOCK_SHOP_KEYS"], message: "JSON {서비스 id: 0x 키 64자리}여야 한다 (값은 출력하지 않는다)" });
    }
    // 사진 저장소 설정은 넷이 다 있거나 다 없어야 한다 (일부만 있으면 이름을 말하고 뜨지 않는다)
    const photo = ["PHOTO_STORE_ENDPOINT", "PHOTO_STORE_BUCKET", "PHOTO_STORE_ACCESS_KEY", "PHOTO_STORE_SECRET_KEY"] as const;
    if (photo.some((n) => env[n] !== undefined)) {
      for (const n of photo) need(n, "사진 저장소 설정은 넷이 함께 있어야 한다");
    }
    if (env.ESCROW_OPERATOR_PRIVATE_KEY !== undefined && !/^0x[0-9a-fA-F]{64}$/.test(env.ESCROW_OPERATOR_PRIVATE_KEY)) { // verify-allow: R2 에스크로 운영자 키 이름
      ctx.addIssue({ code: "custom", path: ["ESCROW_OPERATOR_PRIVATE_KEY"], message: "0x + 64자리 16진수여야 한다 (값은 출력하지 않는다)" }); // verify-allow: R2 에스크로 운영자 키 이름
    }
    if (env.POUCHI_ADAPTER === "beta8") {
      need("POUCHI_TENANT_ID", "POUCHI_ADAPTER=beta8일 때");
      need("POUCHI_APP_KEY", "POUCHI_ADAPTER=beta8일 때");
      need("POUCHI_API_URL", "POUCHI_ADAPTER=beta8일 때");
      need("POUCHI_APP_ID", "POUCHI_ADAPTER=beta8일 때");
      need("POUCHI_APP_ORIGIN", "POUCHI_ADAPTER=beta8일 때");
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** 마이그레이션 명령은 DATABASE_URL만 본다. */
export const DatabaseEnvSchema = z.object({ DATABASE_URL: shape.DATABASE_URL });
