import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inject } from "vitest";
import { AppModule } from "./app.module";
import { ConfigError } from "./config/config";

describe("AppModule", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("필수 환경 변수가 비면 변수 이름을 말하고 뜨지 않는다", async () => {
    for (const name of ["DATABASE_URL", "SESSION_SECRET", "PHONE_ENC_KEY", "LLM_PROVIDER", "POUCHI_ADAPTER"]) vi.stubEnv(name, "");
    await expect(Test.createTestingModule({ imports: [AppModule] }).compile()).rejects.toThrow(ConfigError);
  });

  it("허용 값 밖 LLM_PROVIDER, POUCHI_ADAPTER면 뜨지 않는다", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x@127.0.0.1:1/x");
    vi.stubEnv("SESSION_SECRET", "s");
    vi.stubEnv("PHONE_ENC_KEY", "p");
    vi.stubEnv("LLM_PROVIDER", "something");
    vi.stubEnv("POUCHI_ADAPTER", "mock");
    await expect(Test.createTestingModule({ imports: [AppModule] }).compile()).rejects.toThrow(/LLM_PROVIDER/);
    vi.stubEnv("LLM_PROVIDER", "recorded");
    vi.stubEnv("POUCHI_ADAPTER", "v5");
    await expect(Test.createTestingModule({ imports: [AppModule] }).compile()).rejects.toThrow(/POUCHI_ADAPTER/);
  });

  it("설정이 맞으면 뜬다", async () => {
    vi.stubEnv("DATABASE_URL", inject("testAdminUrl"));
    vi.stubEnv("SESSION_SECRET", "s");
    vi.stubEnv("PHONE_ENC_KEY", "p");
    vi.stubEnv("LLM_PROVIDER", "recorded");
    vi.stubEnv("POUCHI_ADAPTER", "mock");
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    await mod.init();
    await mod.close();
  });
});
