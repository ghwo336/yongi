import { API_ROUTES } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakeSessionModule } from "../../../test/session";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { DbModule, PG_POOL } from "../../db/db.module";
import { ChainReader } from "../chain/chain-reader";
import { JobsService } from "../jobs/jobs.service";
import { HealthModule } from "./health.module";

describe("health (통합, 의존을 하나씩 죽여 본다)", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });

  type Deps = { rpc?: "ok" | "down"; queue?: "ok" | "down"; db?: "ok" | "down" };
  async function withApp<T>(deps: Deps, run: (app: TestApp) => Promise<T>): Promise<T> {
    const app = await startApp({ imports: [DbModule, fakeSessionModule({}), HealthModule], config: { databaseUrl: t.url } }, (b) => {
      b.overrideProvider(ChainReader).useValue({
        latestBlock: async () => {
          if (deps.rpc === "down") throw new Error("rpc down");
          return { number: 1n, timestampMs: 1_800_000_000_000 };
        },
      });
      b.overrideProvider(JobsService).useValue({
        // 모듈이 시작할 때 작업을 등록한다 (calls)
        register: () => undefined,
        backlog: async () => {
          if (deps.queue === "down") throw new Error("queue down");
          return 3;
        },
      });
      b.overrideProvider(PG_POOL).useValue({
        query: async () => {
          if (deps.db === "down") throw new Error("db down");
          return { rows: [{}] };
        },
      });
    });
    try {
      return await run(app);
    } finally {
      await app.close();
    }
  }

  it("GET /health는 인증 없이 { ok }만 준다 (버전, 주소, 키 이름이 없다)", async () => {
    await withApp({}, async (app) => {
      const { data } = await callRoute(app, API_ROUTES.health);
      expect(data).toEqual({ ok: true });
    });
  });

  it("GET /health/deep: 키가 없으면 401, 사용자 세션이면 403, 운영자 키면 통과", async () => {
    await withApp({}, async (app) => {
      expect((await app.call("GET", "/health/deep")).status).toBe(401);
      expect((await app.call("GET", "/health/deep", { token: "some-user-session" })).status).toBe(403);
      const { data } = await callRoute(app, API_ROUTES.healthDeep, { token: "test-admin-key" });
      expect(data).toEqual({ ok: true, db: true, rpcLastBlockAtMs: 1_800_000_000_000, bridge: false, queueBacklog: 3 });
    });
  });

  it("RPC가 죽으면 마지막 블록 시각이 빠지고 나머지는 그대로 (ok는 DB와 큐가 정한다)", async () => {
    await withApp({ rpc: "down" }, async (app) => {
      const { data } = await callRoute(app, API_ROUTES.healthDeep, { token: "test-admin-key" });
      expect(data).toEqual({ ok: true, db: true, bridge: false, queueBacklog: 3 });
    });
  });

  it("큐가 죽으면 ok가 거짓이고 밀림은 0", async () => {
    await withApp({ queue: "down" }, async (app) => {
      const { data } = await callRoute(app, API_ROUTES.healthDeep, { token: "test-admin-key" });
      expect(data).toMatchObject({ ok: false, db: true, queueBacklog: 0 });
    });
  });

  it("DB가 죽으면 ok가 거짓이고 db가 거짓", async () => {
    await withApp({ db: "down" }, async (app) => {
      const { data } = await callRoute(app, API_ROUTES.healthDeep, { token: "test-admin-key" });
      expect(data).toMatchObject({ ok: false, db: false });
    });
  });
});
