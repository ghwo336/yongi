import "reflect-metadata";
import type { DynamicModule, ModuleMetadata, Type } from "@nestjs/common";
import { Global, Module } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { CommonModule } from "../src/common/common.module";
import { APP_CONFIG } from "../src/config/config";
import type { AppConfig } from "../src/config/config";
import { testConfig } from "./config";

export type TestApp = {
  app: NestExpressApplication;
  url: string;
  close(): Promise<void>;
  /** fetch 도우미: 경로는 `/api` 뒤부터. */
  call(method: string, path: string, init?: { token?: string; body?: unknown; headers?: Record<string, string>; rawBody?: string }): Promise<{
    status: number;
    json: unknown;
    headers: Headers;
  }>;
};

function parseJson(text: string): unknown {
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function configModule(config: AppConfig): Type<unknown> {
  @Global()
  @Module({ providers: [{ provide: APP_CONFIG, useValue: config }], exports: [APP_CONFIG] })
  class TestConfigModule {}
  return TestConfigModule;
}

/** Nest 시험 앱을 실제 포트(0)로 띄운다. 접두사 /api, 에러 필터와 가드는 실제 코드. */
export async function startApp(
  metadata: ModuleMetadata & { config?: Partial<AppConfig> },
  customize?: (builder: ReturnType<typeof Test.createTestingModule>) => void,
): Promise<TestApp> {
  const { config, imports = [], ...rest } = metadata;
  const builder = Test.createTestingModule({
    imports: [configModule(testConfig(config)), CommonModule, ...(imports as (Type<unknown> | DynamicModule)[])],
    ...rest,
  });
  customize?.(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  return {
    app,
    url,
    close: () => app.close(),
    async call(method, path, init = {}) {
      const headers: Record<string, string> = { ...(init.headers ?? {}) };
      if (init.token !== undefined) headers["authorization"] = "Bearer " + init.token;
      let body: string | undefined;
      if (init.rawBody !== undefined) body = init.rawBody;
      else if (init.body !== undefined) {
        body = JSON.stringify(init.body);
        headers["content-type"] = "application/json";
      }
      const res = await fetch(url + "/api" + path, { method, headers, ...(body === undefined ? {} : { body }) });
      const text = await res.text();
      const json = parseJson(text);
      return { status: res.status, json, headers: res.headers };
    },
  };
}
