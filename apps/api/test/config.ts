import type { AppConfig } from "../src/config/config";

/** 시험 전용 설정. 값은 모두 가짜다 (비밀 아님). */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    databaseUrl: "postgres://yongi_test:yongi_test@127.0.0.1:54329/yongi_test",
    sessionSecret: "test-session-secret",
    phoneEncKey: "test-phone-key",
    llm: { provider: "recorded", reasoningEffort: "low", maxOutputTokens: 400, historyTurns: 20 },
    agent: { cardCooldownSec: 30, maxToolCalls: 10 },
    pouchi: { adapter: "mock" },
    bridge: { sharedSecret: "test-bridge-secret" },
    adminApiKey: "test-admin-key",
    worker: false,
    demoPeers: false,
    ...overrides,
  };
}
