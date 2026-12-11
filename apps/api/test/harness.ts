import "reflect-metadata";
import type { DynamicModule, ModuleMetadata, Type } from "@nestjs/common";
import { Global, Module } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { ResponseBody, RouteDef } from "@yongi/shared";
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
  /** listen 전에 express에 직접 붙일 것 (main.ts가 Nest 경로보다 먼저 붙이는 것과 같은 자리) */
  beforeListen?: (app: NestExpressApplication) => void,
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
  beforeListen?.(app);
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

/** 경로 정의(`API_ROUTES.xxx`)로 요청하고, 상태와 응답 본문이 그 정의와 같은지 검사한다 (스키마 왕복). */
export async function callRoute<R extends RouteDef>(
  t: TestApp,
  route: R,
  init: { token?: string; params?: Record<string, string>; query?: Record<string, string>; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: ResponseBody<R> }> {
  let path: string = route.path;
  for (const [k, v] of Object.entries(init.params ?? {})) path = path.replace(":" + k, encodeURIComponent(v));
  const qs = init.query === undefined ? "" : "?" + new URLSearchParams(init.query).toString();
  const res = await t.call(route.method, path + qs, {
    ...(init.token === undefined ? {} : { token: init.token }),
    ...(init.body === undefined ? {} : { body: init.body }),
    ...(init.headers === undefined ? {} : { headers: init.headers }),
  });
  if (res.status !== route.response.status) {
    throw new Error("상태 " + res.status + " (기대 " + route.response.status + "): " + JSON.stringify(res.json));
  }
  if ("schema" in route.response) {
    return { status: res.status, data: route.response.schema.parse(res.json) as ResponseBody<R> };
  }
  return { status: res.status, data: undefined as ResponseBody<R> };
}
