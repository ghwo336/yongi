import { Logger } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { testConfig } from "../../../test/config";
import { sleep, waitFor } from "../../../test/wait";
import { JobsService, retryLimitFor } from "./jobs.service";

describe("JobsService (실제 Postgres, pg-boss)", () => {
  let t: TestDb;
  const services: JobsService[] = [];
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterEach(async () => {
    while (services.length > 0) await services.pop()?.onApplicationShutdown();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await t.drop();
  });

  function make(worker: boolean): JobsService {
    const svc = new JobsService(testConfig({ databaseUrl: t.url, worker }), { pollingIntervalSeconds: 0.5 });
    services.push(svc);
    return svc;
  }

  it("등록한 처리기가 넣은 작업을 받고 페이로드와 키를 준다", async () => {
    const jobs = make(true);
    const seen: Array<{ payload: unknown; key: string; attempt: number }> = [];
    jobs.register<{ n: number }>("test.basic", async (payload, ctx) => {
      seen.push({ payload, key: ctx.key, attempt: ctx.attempt });
    });
    await jobs.onApplicationBootstrap();
    expect(await jobs.enqueue("test.basic", "k-1", { n: 1 })).toBe(true);
    await waitFor(() => seen.length === 1);
    expect(seen[0]).toEqual({ payload: { n: 1 }, key: "k-1", attempt: 1 });
  });

  it("같은 이름, 같은 키가 대기 중이면 두 번 넣어도 처리는 한 번이다 (처리기가 없는 쪽에서 넣어 경쟁이 없다)", async () => {
    const apiSide = make(false);
    await apiSide.onApplicationBootstrap();
    expect(await apiSide.enqueue("test.dedupe", "same", {})).toBe(true);
    expect(await apiSide.enqueue("test.dedupe", "same", {})).toBe(false);
    expect((await t.pool.query("select 1 from pgboss.job where name = 'test.dedupe' and singleton_key = 'same'")).rowCount).toBe(1);
    const worker = make(true);
    let runs = 0;
    worker.register("test.dedupe", async () => {
      runs += 1;
    });
    await worker.onApplicationBootstrap();
    await waitFor(() => runs >= 1, 8000);
    await sleep(1200);
    expect(runs).toBe(1);
  });

  it("실패하면 대기 뒤 다시 하고, 두 번째에 성공하면 끝난다 (attempt가 늘어난다)", async () => {
    const jobs = make(true);
    const attempts: number[] = [];
    jobs.register(
      "test.retry",
      async (_p, ctx) => {
        attempts.push(ctx.attempt);
        if (ctx.attempt === 1) throw new Error("일부러 실패");
      },
      { retryLimit: 3, retryDelaySec: 1 },
    );
    await jobs.onApplicationBootstrap();
    await jobs.enqueue("test.retry", "r1", {});
    await waitFor(() => attempts.length >= 2, 15_000);
    expect(attempts.slice(0, 2)).toEqual([1, 2]);
  });

  it("재시도 상한을 넘으면 멈추고 운영 알림(로그)을 남긴다", async () => {
    const errors = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const jobs = make(true);
    let runs = 0;
    jobs.register(
      "test.exhaust",
      async () => {
        runs += 1;
        throw new Error("항상 실패");
      },
      { retryLimit: 1, retryDelaySec: 1 },
    );
    await jobs.onApplicationBootstrap();
    await jobs.enqueue("test.exhaust", "x1", {});
    await waitFor(() => errors.mock.calls.some((c) => String(c[0]).includes("재시도 상한 초과")), 15_000);
    await sleep(2500);
    expect(runs).toBe(2);
    const logged = errors.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("test.exhaust");
  });

  it("미래 시각으로 넣은 작업은 돌지 않고 시작 시각이 그대로 저장되고, 이미 지난 시각이면 바로 돈다 (시계 차이에 기대지 않는다)", async () => {
    const jobs = make(true);
    const ran: string[] = [];
    jobs.register<Record<string, never>>("test.later", async (_p, ctx) => {
      ran.push(ctx.key);
    });
    await jobs.onApplicationBootstrap();
    const farFuture = new Date(Date.now() + 3_600_000);
    await jobs.enqueue("test.later", "future", {}, farFuture);
    await jobs.enqueue("test.later", "past", {}, new Date(Date.now() - 3_600_000));
    await waitFor(() => ran.includes("past"), 8000);
    await sleep(1500);
    expect(ran).toEqual(["past"]);
    const row = await t.pool.query("select start_after from pgboss.job where name = 'test.later' and singleton_key = 'future'");
    expect(Math.abs(row.rows[0].start_after.getTime() - farFuture.getTime())).toBeLessThan(1000);
  });

  it("이미 만들어진 큐의 재시도 정책도 규칙대로 바꾼다 (calls., payment., deal. 는 0)", async () => {
    const { PgBoss } = await import("pg-boss");
    const raw = new PgBoss({ connectionString: t.url, supervise: false, schedule: false });
    await raw.start();
    for (const name of ["calls.legacy", "deal.legacy", "payment.legacy"]) await raw.createQueue(name, { retryLimit: 5 });
    await raw.stop({ graceful: false, timeout: 1000 });
    const jobs = make(false);
    for (const name of ["calls.legacy", "deal.legacy", "payment.legacy"]) await jobs.enqueue(name, "k", {});
    const rows = await t.pool.query("select name, retry_limit from pgboss.queue where name like '%.legacy' order by name");
    expect(rows.rows.map((r: { retry_limit: number }) => r.retry_limit)).toEqual([0, 0, 0]);
    expect(retryLimitFor("deal.release", 0)).toBe(0);
    expect(() => retryLimitFor("deal.shipBy", 2)).toThrow();
  });

  it("api 프로세스(WORKER 아님)는 넣기만 하고 처리하지 않는다", async () => {
    const apiSide = make(false);
    let runs = 0;
    apiSide.register("test.apionly", async () => {
      runs += 1;
    });
    await apiSide.onApplicationBootstrap();
    expect(await apiSide.enqueue("test.apionly", "a1", {})).toBe(true);
    await sleep(1500);
    expect(runs).toBe(0);
    expect(await apiSide.backlog()).toBeGreaterThanOrEqual(1);
    // 작업자가 뜨면 그제야 처리한다
    const worker = make(true);
    worker.register("test.apionly", async () => {
      runs += 1;
    });
    await worker.onApplicationBootstrap();
    await waitFor(() => runs === 1, 8000);
  });

  it("cron을 준 처리기는 작업자가 뜰 때 주기 작업으로 등록된다", async () => {
    const jobs = make(true);
    jobs.register("test.cron", async () => undefined, { cron: "* * * * *" });
    await jobs.onApplicationBootstrap();
    await waitFor(async () => {
      const r = await t.pool.query("select cron from pgboss.schedule where name = 'test.cron'");
      return r.rows.length === 1 && r.rows[0].cron === "* * * * *";
    });
  });

  it("결제, 전화 작업(payment., calls.)은 재시도 횟수 0: 등록 없이 넣기만 하는 쪽도, 재시도를 요청하면 거절", async () => {
    const apiSide = make(false);
    await apiSide.enqueue("calls.scheduled", "c1", {});
    await apiSide.enqueue("payment.check", "p1", {});
    await apiSide.enqueue("notifications.other", "n1", {});
    const rows = await t.pool.query("select name, retry_limit from pgboss.queue where name in ('calls.scheduled','payment.check','notifications.other') order by name");
    expect(rows.rows).toEqual([
      { name: "calls.scheduled", retry_limit: 0 },
      { name: "notifications.other", retry_limit: 5 },
      { name: "payment.check", retry_limit: 0 },
    ]);
    expect(() => make(true).register("calls.retrying", async () => undefined, { retryLimit: 3 })).toThrow(/자동 재시도/);
    expect(retryLimitFor("payment.x", 0)).toBe(0);
    expect(retryLimitFor("indexer.poll")).toBe(5);
  });

  it("전화 작업이 실패해도 다시 돌지 않는다 (사람이 다시 누를 때만)", async () => {
    const jobs = make(true);
    let runs = 0;
    jobs.register("calls.failing", async () => {
      runs += 1;
      throw new Error("일부러 실패");
    });
    await jobs.onApplicationBootstrap();
    await jobs.enqueue("calls.failing", "f1", {});
    await waitFor(() => runs >= 1);
    await sleep(3500);
    expect(runs).toBe(1);
  });

  it("같은 이름의 처리기를 두 번 등록하면 던진다", () => {
    const jobs = make(true);
    jobs.register("test.twice", async () => undefined);
    expect(() => jobs.register("test.twice", async () => undefined)).toThrow(/이미 등록/);
  });
});
