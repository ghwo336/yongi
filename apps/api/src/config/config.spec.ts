import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertEscrowKeyAllowed, assertMockKeysAllowed, ConfigError, isLocalDatabaseUrl, loadConfig, resolveDemoPeers } from "./config";
import { ENV_NAMES } from "./env";

const GOOD = {
  DATABASE_URL: "postgres://u:p@127.0.0.1:1/db",
  SESSION_SECRET: "test-session-secret",
  PHONE_ENC_KEY: "test-phone-key",
  LLM_PROVIDER: "recorded",
  POUCHI_ADAPTER: "mock",
};

function without(name: string): Record<string, string> {
  const copy: Record<string, string> = { ...GOOD };
  delete copy[name];
  return copy;
}

describe("LLM_PROVIDER=openai", () => {
  const OPENAI = { ...GOOD, LLM_PROVIDER: "openai" };
  it("키와 모델이 있으면 설정이 된다", () => {
    const cfg = loadConfig({ ...OPENAI, LLM_API_KEY: "k", LLM_MODEL: "m" });
    expect(cfg.llm).toEqual({ provider: "openai", apiKey: "k", model: "m", reasoningEffort: "low", maxOutputTokens: 400, historyTurns: 20 });
  });
  it("추론 세기는 비우면 low, 허용 값은 그대로", () => {
    const base = { ...OPENAI, LLM_API_KEY: "k", LLM_MODEL: "m" };
    expect(loadConfig(base).llm.reasoningEffort).toBe("low");
    expect(loadConfig({ ...base, LLM_REASONING_EFFORT: "" }).llm.reasoningEffort).toBe("low");
    for (const v of ["omit", "none", "low", "medium", "high"]) expect(loadConfig({ ...base, LLM_REASONING_EFFORT: v }).llm.reasoningEffort).toBe(v);
  });
  it("추론 세기가 허용 값 밖이면 그 이름을 말하고 뜨지 않는다", () => {
    try {
      loadConfig({ ...OPENAI, LLM_API_KEY: "k", LLM_MODEL: "m", LLM_REASONING_EFFORT: "max" });
      expect.unreachable("던져야 한다");
    } catch (e) {
      expect((e as ConfigError).names).toEqual(["LLM_REASONING_EFFORT"]);
    }
  });
  it("출력 토큰 상한과 대화 턴 수는 비우면 기본값, 양의 정수만 받는다", () => {
    const base = { ...OPENAI, LLM_API_KEY: "k", LLM_MODEL: "m" };
    expect(loadConfig({ ...base, LLM_MAX_OUTPUT_TOKENS: "", LLM_HISTORY_TURNS: "" }).llm).toMatchObject({ maxOutputTokens: 400, historyTurns: 20 });
    expect(loadConfig({ ...base, LLM_MAX_OUTPUT_TOKENS: "150", LLM_HISTORY_TURNS: "8" }).llm).toMatchObject({ maxOutputTokens: 150, historyTurns: 8 });
    for (const name of ["LLM_MAX_OUTPUT_TOKENS", "LLM_HISTORY_TURNS"]) {
      for (const bad of ["0", "-1", "1.5", "abc", "999999"]) {
        try {
          loadConfig({ ...base, [name]: bad });
          expect.unreachable("던져야 한다: " + name + "=" + bad);
        } catch (e) {
          expect((e as ConfigError).names).toEqual([name]);
        }
      }
    }
  });
  it.each(["LLM_API_KEY", "LLM_MODEL"])("%s가 비면 그 이름을 말하고 뜨지 않는다", (name) => {
    const env: Record<string, string> = { ...OPENAI, LLM_API_KEY: "k", LLM_MODEL: "m", [name]: "" };
    try {
      loadConfig(env);
      expect.unreachable("던져야 한다");
    } catch (e) {
      expect((e as ConfigError).names).toEqual([name]);
    }
  });
});

// verify-allow: R5 시험용 가짜 값 (비밀 아님)
const POUCHI_REAL = { POUCHI_TENANT_ID: "t", POUCHI_APP_KEY: "k", POUCHI_API_URL: "https://pouchi.invalid", POUCHI_APP_ID: "app.example.test", POUCHI_APP_ORIGIN: "https://app.example.test" };

describe("구글 연결 설정", () => {
  it("클라이언트 ID와 토큰 키가 있어야 설정이 생기고, 하나라도 비면 없다 (연결은 설정 없음으로 거절된다)", () => {
    const full = { GOOGLE_OAUTH_CLIENT_ID: "cid", GOOGLE_OAUTH_CLIENT_SECRET: "sec", CONNECTION_TOKEN_KEY: "k".repeat(32) };
    expect(loadConfig({ ...GOOD, ...full }).google).toEqual({ clientId: "cid", clientSecret: "sec", tokenKey: "k".repeat(32) });
    for (const name of ["GOOGLE_OAUTH_CLIENT_ID", "CONNECTION_TOKEN_KEY"]) expect(loadConfig({ ...GOOD, ...full, [name]: "" }).google).toBeUndefined();
    expect(loadConfig(GOOD).google).toBeUndefined();
  });

  it("시크릿이 비어도 설정이 생긴다 (설치형 iOS 클라이언트는 시크릿이 없다)", () => {
    const env = { ...GOOD, GOOGLE_OAUTH_CLIENT_ID: "cid", GOOGLE_OAUTH_CLIENT_SECRET: "", CONNECTION_TOKEN_KEY: "k".repeat(32) };
    const google = loadConfig(env).google;
    expect(google).toEqual({ clientId: "cid", tokenKey: "k".repeat(32) });
    expect(google).not.toHaveProperty("clientSecret");
  });

  it("연결 토큰 키가 32자보다 짧으면 그 이름을 말하고 뜨지 않는다", () => {
    const env = { ...GOOD, GOOGLE_OAUTH_CLIENT_ID: "cid", GOOGLE_OAUTH_CLIENT_SECRET: "sec", CONNECTION_TOKEN_KEY: "k".repeat(31) };
    try {
      loadConfig(env);
      expect.unreachable("던져야 한다");
    } catch (e) {
      expect((e as ConfigError).names).toEqual(["CONNECTION_TOKEN_KEY"]);
    }
    expect(loadConfig({ ...env, CONNECTION_TOKEN_KEY: "k".repeat(32) }).google?.tokenKey).toHaveLength(32);
  });
});

describe("loadConfig", () => {
  it("필수 값이 다 있으면 설정을 만든다 (선택 값은 비어도 된다)", () => {
    const cfg = loadConfig({ ...GOOD, ADMIN_API_KEY: "", WORKER: "" });
    expect(cfg.llm.provider).toBe("recorded");
    expect(cfg.pouchi.adapter).toBe("mock");
    expect(cfg.adminApiKey).toBeUndefined();
    expect(cfg.worker).toBe(false);
  });

  it.each(["DATABASE_URL", "SESSION_SECRET", "PHONE_ENC_KEY", "LLM_PROVIDER", "POUCHI_ADAPTER"])(
    "%s가 비면 그 이름을 말하고 뜨지 않는다",
    (name) => {
      for (const env of [without(name), { ...GOOD, [name]: "" }]) {
        try {
          loadConfig(env);
          expect.unreachable("던져야 한다");
        } catch (e) {
          expect(e).toBeInstanceOf(ConfigError);
          expect((e as ConfigError).names).toEqual([name]);
          expect((e as ConfigError).message).toContain(name);
        }
      }
    },
  );

  it("필수 값이 여럿 비면 모두 말한다", () => {
    try {
      loadConfig({});
      expect.unreachable();
    } catch (e) {
      expect((e as ConfigError).names).toEqual(
        expect.arrayContaining(["DATABASE_URL", "SESSION_SECRET", "PHONE_ENC_KEY", "LLM_PROVIDER", "POUCHI_ADAPTER"]),
      );
    }
  });

  it("LLM_PROVIDER, POUCHI_ADAPTER가 허용 값 밖이면 뜨지 않는다", () => {
    expect(() => loadConfig({ ...GOOD, LLM_PROVIDER: "openai" })).toThrow(/LLM_PROVIDER/);
    expect(() => loadConfig({ ...GOOD, POUCHI_ADAPTER: "v5" })).toThrow(/POUCHI_ADAPTER/);
    expect(loadConfig({ ...GOOD, POUCHI_ADAPTER: "beta8", ...POUCHI_REAL }).pouchi.adapter).toBe("beta8");
  });

  it("WORKER는 비우거나 1만 허용한다", () => {
    expect(loadConfig({ ...GOOD, WORKER: "1" }).worker).toBe(true);
    expect(() => loadConfig({ ...GOOD, WORKER: "yes" })).toThrow(/WORKER/);
  });

  it("조건 필수: POUCHI_ADAPTER=beta8이면 파우치 값 다섯이 필요하다 (선택 셋은 비어도 된다)", () => {
    try {
      loadConfig({ ...GOOD, POUCHI_ADAPTER: "beta8" });
      expect.unreachable();
    } catch (e) {
      expect((e as ConfigError).names).toEqual(["POUCHI_TENANT_ID", "POUCHI_APP_KEY", "POUCHI_API_URL", "POUCHI_APP_ID", "POUCHI_APP_ORIGIN"]);
    }
    const cfg = loadConfig({ ...GOOD, POUCHI_ADAPTER: "beta8", ...POUCHI_REAL, POUCHI_APP_NAME: "", POUCHI_BRIDGE_ISSUER: "", POUCHI_ENVIRONMENT: "" });
    expect(cfg.pouchi).toMatchObject({ tenantId: "t", apiUrl: "https://pouchi.invalid", appId: "app.example.test", appOrigin: "https://app.example.test" });
    expect(cfg.pouchi.appName).toBeUndefined();
    expect(cfg.pouchi.environment).toBeUndefined();
  });

  it("INTRO_VIDEO_FILE: 비면 없고, 절대 경로만 받는다 (DR-113)", () => {
    expect(loadConfig({ ...GOOD, INTRO_VIDEO_FILE: "" })).not.toHaveProperty("introVideoFile");
    expect(loadConfig({ ...GOOD, INTRO_VIDEO_FILE: "/srv/yongi/intro.mp4" }).introVideoFile).toBe("/srv/yongi/intro.mp4");
    try {
      loadConfig({ ...GOOD, INTRO_VIDEO_FILE: "intro.mp4" });
      expect.unreachable("던져야 한다");
    } catch (e) {
      expect((e as ConfigError).names).toEqual(["INTRO_VIDEO_FILE"]);
    }
  });

  it("mock이면 파우치 값을 읽지 않아도 된다", () => {
    expect(loadConfig({ ...GOOD, POUCHI_ADAPTER: "mock" }).pouchi.tenantId).toBeUndefined();
  });
});

describe("예시 파일과 스키마", () => {
  const read = (rel: string): string => readFileSync(new URL("../../" + rel, import.meta.url), "utf8");
  const names = (text: string): string[] =>
    text
      .split("\n")
      .map((l) => /^([A-Z][A-Z0-9_]*)=/.exec(l)?.[1])
      .filter((n): n is string => n !== undefined);

  it("예시 파일의 이름은 모두 스키마가 안다 (escrow 예시 포함, 단계 7)", () => {
    const known = new Set(ENV_NAMES);
    for (const file of [".env.example", "pouchi.env.example", "escrow.env.example"]) {
      for (const n of names(read(file))) expect(known.has(n), file + " " + n).toBe(true);
    }
  });

  it("예시 파일에서 [필수]로 표시된 이름은 스키마도 필수다", () => {
    const lines = read(".env.example").split("\n");
    const requiredNames: string[] = [];
    lines.forEach((l, i) => {
      const n = /^([A-Z][A-Z0-9_]*)=/.exec(l)?.[1];
      if (n !== undefined && /^#\s*\[필수\]/.test(lines[i - 1] ?? "")) requiredNames.push(n);
    });
    expect(requiredNames.length).toBeGreaterThan(3);
    for (const n of requiredNames) {
      const env = { ...GOOD } as Record<string, string>;
      delete env[n];
      expect(() => loadConfig(env), n).toThrow(n);
    }
  });

  it("MOCK_SHOP_KEYS는 비워도 된다. 값이 있으면 JSON {서비스: 0x 64자리}여야 하고, 틀리면 이름만 말하고 값은 말하지 않는다", () => {
    expect(loadConfig({ ...GOOD }).mockShopKeys).toBeUndefined();
    const key = "0x" + "ab".repeat(32);
    expect(loadConfig({ ...GOOD, MOCK_SHOP_KEYS: JSON.stringify({ "order-mock": key }) }).mockShopKeys).toEqual({ "order-mock": key });
    for (const bad of ["not json", JSON.stringify({ "order-mock": "0x12" }), JSON.stringify({ "other-mock": key })]) {
      expect(() => loadConfig({ ...GOOD, MOCK_SHOP_KEYS: bad }), bad).toThrow(/MOCK_SHOP_KEYS/);
    }
    try {
      loadConfig({ ...GOOD, MOCK_SHOP_KEYS: JSON.stringify({ "order-mock": "0x12" }) });
    } catch (error) {
      expect(String(error)).not.toContain("0x12");
    }
  });

  it("목 가게 키는 테스트넷에서만: 메인넷 프로필에서 키가 있으면 뜨지 않고, 없거나 테스트넷이면 통과", () => {
    expect(() => assertMockKeysAllowed(true, "mainnet")).toThrow(/MOCK_SHOP_KEYS/);
    expect(() => assertMockKeysAllowed(false, "mainnet")).not.toThrow();
    expect(() => assertMockKeysAllowed(true, "testnet")).not.toThrow();
  });
});

describe("중고 설정 (사진 저장소, 에스크로 운영자 키)", () => {
  const PHOTO = { PHOTO_STORE_ENDPOINT: "https://s3.example.com", PHOTO_STORE_BUCKET: "b", PHOTO_STORE_ACCESS_KEY: "ak", PHOTO_STORE_SECRET_KEY: "sk" };
  const KEY = "0x" + "ab".repeat(32);

  it("비어 있으면 둘 다 없다 (중고 기능만 설정 없음으로 거절한다)", () => {
    const cfg = loadConfig(GOOD);
    expect(cfg.photoStore).toBeUndefined();
    expect(cfg.escrowOperatorKey).toBeUndefined();
    expect(loadConfig({ ...GOOD, PHOTO_STORE_BUCKET: "", ESCROW_OPERATOR_PRIVATE_KEY: "" }).photoStore).toBeUndefined();
  });

  it("사진 저장소는 넷이 다 있어야 한다. 일부만 있으면 비어 있는 이름을 말하고 뜨지 않는다", () => {
    expect(loadConfig({ ...GOOD, ...PHOTO }).photoStore).toEqual({ endpoint: "https://s3.example.com", bucket: "b", accessKey: "ak", secretKey: "sk" });
    try {
      loadConfig({ ...GOOD, PHOTO_STORE_ENDPOINT: "https://s3.example.com", PHOTO_STORE_BUCKET: "b" });
      expect.unreachable("던져야 한다");
    } catch (e) {
      expect((e as ConfigError).names.sort()).toEqual(["PHOTO_STORE_ACCESS_KEY", "PHOTO_STORE_SECRET_KEY"]);
    }
  });

  it("에스크로 운영자 키: 모양이 맞으면 받고, 틀리면 값은 말하지 않고 이름만 말한다", () => {
    expect(loadConfig({ ...GOOD, ESCROW_OPERATOR_PRIVATE_KEY: KEY }).escrowOperatorKey).toBe(KEY);
    try {
      loadConfig({ ...GOOD, ESCROW_OPERATOR_PRIVATE_KEY: "0x1234" });
      expect.unreachable("던져야 한다");
    } catch (e) {
      expect((e as ConfigError).names).toEqual(["ESCROW_OPERATOR_PRIVATE_KEY"]);
      expect((e as Error).message).not.toContain("0x1234");
    }
  });

  it("메인넷 프로필에서 에스크로 운영자 키가 있으면 뜨지 않는다", () => {
    expect(() => assertEscrowKeyAllowed(true, "mainnet")).toThrow(ConfigError);
    expect(() => assertEscrowKeyAllowed(true, "preview")).toThrow(ConfigError);
    expect(() => assertEscrowKeyAllowed(false, "mainnet")).not.toThrow();
    expect(() => assertEscrowKeyAllowed(true, "testnet")).not.toThrow();
  });

  describe("데모 상대 구동기 스위치 (DEMO_PEERS, 개발 전용)", () => {
    it("기본은 꺼져 있다 (값이 없거나 비어 있다)", () => {
      expect(loadConfig({ ...GOOD }).demoPeers).toBe(false);
      expect(loadConfig({ ...GOOD, DEMO_PEERS: "" }).demoPeers).toBe(false);
    });

    it("DEMO_PEERS=1이고 운영이 아니면 켜진다 (NODE_ENV가 없거나 development)", () => {
      expect(loadConfig({ ...GOOD, DEMO_PEERS: "1" }).demoPeers).toBe(true);
      expect(loadConfig({ ...GOOD, DEMO_PEERS: "1", NODE_ENV: "development" }).demoPeers).toBe(true);
    });

    it("운영(NODE_ENV=production)에서 켜 달라는 값이 있으면 서버가 뜨지 않는다 (조용히 끄지 않고 이름을 말한다)", () => {
      expect(() => loadConfig({ ...GOOD, DEMO_PEERS: "1", NODE_ENV: "production" })).toThrow(/DEMO_PEERS/);
      // 운영에서 값이 없으면 그냥 꺼져 있다
      expect(loadConfig({ ...GOOD, NODE_ENV: "production" }).demoPeers).toBe(false);
    });

    it("메인넷 설정에서는 켤 수 없다. 1 말고는 허용 값이 아니다", () => {
      const local = "postgres://u:p@127.0.0.1:54330/db";
      expect(() => resolveDemoPeers(true, undefined, "mainnet", local)).toThrow(ConfigError);
      expect(() => resolveDemoPeers(true, undefined, "preview", local)).toThrow(ConfigError);
      expect(resolveDemoPeers(true, undefined, "testnet", local)).toBe(true);
      expect(resolveDemoPeers(false, "production", "mainnet", "postgres://u:p@db.example.com/x")).toBe(false);
      expect(() => loadConfig({ ...GOOD, DEMO_PEERS: "true" })).toThrow(/DEMO_PEERS/);
    });

    it("DATABASE_URL이 원격이면 NODE_ENV가 비어 있어도 켤 수 없다 (NODE_ENV는 아무도 정하지 않는다). 127.0.0.1, localhost, ::1만 로컬이다", () => {
      expect(() => loadConfig({ ...GOOD, DEMO_PEERS: "1", DATABASE_URL: "postgres://u:p@db.internal.example.com:5432/yongi" })).toThrow(/DEMO_PEERS/);
      expect(() => loadConfig({ ...GOOD, DEMO_PEERS: "1", DATABASE_URL: "postgres://u:p@127.0.0.1.evil.example/yongi" })).toThrow(/DEMO_PEERS/);
      expect(loadConfig({ ...GOOD, DEMO_PEERS: "1", DATABASE_URL: "postgres://u:p@localhost:54330/yongi" }).demoPeers).toBe(true);
      expect(loadConfig({ ...GOOD, DEMO_PEERS: "1", DATABASE_URL: "postgres://u:p@[::1]:5432/yongi" }).demoPeers).toBe(true);
      // 켜 달라고 하지 않으면 원격이어도 상관없다 (운영 서버)
      expect(loadConfig({ ...GOOD, DATABASE_URL: "postgres://u:p@db.internal.example.com:5432/yongi" }).demoPeers).toBe(false);
      // 쿼리의 host가 주소의 호스트를 덮어쓴다 (pg는 그쪽으로 연결한다)
      expect(isLocalDatabaseUrl("postgres://u:p@localhost:5432/db?host=db.remote.example")).toBe(false);
      expect(isLocalDatabaseUrl("postgres://u:p@localhost:5432/db?hostaddr=10.0.0.5")).toBe(false);
      expect(isLocalDatabaseUrl("postgres:///db?host=localhost")).toBe(false);
      expect(() => loadConfig({ ...GOOD, DEMO_PEERS: "1", DATABASE_URL: "postgres://u:p@localhost:5432/db?host=db.remote.example" })).toThrow(/DEMO_PEERS/);
      expect(["postgres://u:p@127.0.0.1/db", "postgres://u:p@localhost/db"].every(isLocalDatabaseUrl)).toBe(true);
      expect(["postgres://u:p@10.0.0.5/db", "not a url", ""].some(isLocalDatabaseUrl)).toBe(false);
    });
  });
});
