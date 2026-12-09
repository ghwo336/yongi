import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { testConfig } from "../../../test/config";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { JobsService } from "../jobs/jobs.service";
import { ConsentRepository } from "./consent.repository";
import { CONSENT_TTL_MS, ConsentService } from "./consent.service";

/** 쓰기 확인 토큰 (Y-34): 대상 `writeId` + action `write`, 10분. 돈 길의 토큰과 서로 쓸 수 없다. */
describe("ConsentService 쓰기 확인 (action write, 실제 Postgres)", () => {
  let t: TestDb;
  let svc: ConsentService;
  let jobs: JobsService;
  const clock = { now: 1_800_000_000_000, nowMs() { return this.now; } };
  let userA: string;
  let userB: string;
  let errand: string;

  beforeAll(async () => {
    t = await createTestDb();
    jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    svc = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs);
    userA = await insertUser(t.db);
    userB = await insertUser(t.db);
    errand = await insertErrand(t.db, userA);
  });
  afterAll(async () => {
    await jobs.onApplicationShutdown();
    await t.drop();
  });

  /** 쓰기 행이 있어야 토큰이 붙는다 (외래 키). 없으면 만든다. */
  const issueWrite = async (writeId: string, payloadHash = "p1") => {
    await t.pool.query("insert into writes (id, user_id, service_id, action, payload, payload_hash, state) values ($1, $2, 'google-calendar', 'create_event', '{}', 'h', 'proposed') on conflict do nothing", [writeId, userA]);
    return svc.issue({ userId: userA, writeId, action: "write", payloadHash });
  };

  it("만료는 10분이고 원문은 저장하지 않는다", async () => {
    const writeId = randomUUID();
    const { token, expiresAtMs } = await issueWrite(writeId);
    expect(expiresAtMs).toBe(clock.now + 10 * 60_000);
    expect(CONSENT_TTL_MS.write).toBe(600_000);
    const rows = await t.pool.query("select * from consents where write_id = $1", [writeId]);
    expect(JSON.stringify(rows.rows)).not.toContain(token);
    expect(rows.rows[0]).toMatchObject({ action: "write", errand_id: null, user_id: userA });
  });

  it("맞는 사용자, writeId, 해시면 한 번 통과하고 두 번째는 CONSENT_USED", async () => {
    const writeId = randomUUID();
    const { token } = await issueWrite(writeId);
    await expect(svc.consume(token, { userId: userA, writeId, payloadHash: "p1", action: "write" })).resolves.toMatchObject({ action: "write" });
    await expect(svc.consume(token, { userId: userA, writeId, payloadHash: "p1", action: "write" })).rejects.toMatchObject({ code: "CONSENT_USED" });
  });

  it("다른 사용자, 다른 writeId, 다른 해시는 CONSENT_INVALID (남의 시도가 토큰을 태우지 않는다)", async () => {
    const writeId = randomUUID();
    const { token } = await issueWrite(writeId);
    await expect(svc.consume(token, { userId: userB, writeId, payloadHash: "p1", action: "write" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    await expect(svc.consume(token, { userId: userA, writeId: randomUUID(), payloadHash: "p1", action: "write" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    await expect(svc.consume(token, { userId: userA, writeId, payloadHash: "p2", action: "write" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    await expect(svc.consume(token, { userId: userA, writeId, payloadHash: "p1", action: "write" })).resolves.toBeDefined();
  });

  it("교차 행동: 쓰기 토큰으로 결제, 전화, 취소, 한도, 용이끼리 확인을 못 한다 (심부름 id를 맞춰도)", async () => {
    const writeId = randomUUID();
    const { token } = await issueWrite(writeId, "same");
    for (const action of ["pay", "call", "cancel", "limit", "peer"] as const) {
      await expect(svc.consume(token, { userId: userA, errandId: errand, payloadHash: "same", action })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    }
    // 행동을 안 적은 심부름 검사도 쓰기 토큰은 통과하지 못한다
    await expect(svc.consume(token, { userId: userA, errandId: errand, payloadHash: "same" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    // writeId 자리에 심부름 id를 넣어도 맞지 않는다
    await expect(svc.consume(token, { userId: userA, writeId: errand, payloadHash: "same", action: "write" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    // 그 모든 시도 뒤에도 토큰은 안 쓴 채다
    await expect(svc.consume(token, { userId: userA, writeId, payloadHash: "same", action: "write" })).resolves.toBeDefined();
  });

  it("교차 행동: 결제 같은 심부름 토큰으로 쓰기를 못 한다 (writeId에 심부름 id를 주거나 다른 uuid여도)", async () => {
    for (const action of ["pay", "call", "cancel", "limit", "peer"] as const) {
      const { token } = await svc.issue({ userId: userA, errandId: errand, action, payloadHash: "h-" + action });
      await expect(svc.consume(token, { userId: userA, writeId: errand, payloadHash: "h-" + action, action: "write" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      await expect(svc.consume(token, { userId: userA, writeId: randomUUID(), payloadHash: "h-" + action, action: "write" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      // 그 토큰은 제 길로는 여전히 쓸 수 있다 (돈 길 동작은 그대로)
      await expect(svc.consume(token, { userId: userA, errandId: errand, payloadHash: "h-" + action, action })).resolves.toMatchObject({ action });
    }
  });

  it("만료되면 CONSENT_EXPIRED (정확히 10분부터)", async () => {
    const writeId = randomUUID();
    const { token, expiresAtMs } = await issueWrite(writeId);
    const input = { userId: userA, writeId, payloadHash: "p1", action: "write" as const };
    clock.now = expiresAtMs;
    await expect(svc.consume(token, input)).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
    clock.now = 1_800_000_000_000;
  });

  it("같은 writeId에 새 토큰을 내면 안 쓴 앞선 토큰은 만료, 다른 writeId는 그대로, 동시 발급도 살아 있는 것은 하나", async () => {
    const w1 = randomUUID();
    const w2 = randomUUID();
    const first = await issueWrite(w1, "a");
    const keep = await issueWrite(w2, "k");
    await issueWrite(w1, "b");
    await expect(svc.consume(first.token, { userId: userA, writeId: w1, payloadHash: "a", action: "write" })).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
    await expect(svc.consume(keep.token, { userId: userA, writeId: w2, payloadHash: "k", action: "write" })).resolves.toBeDefined();
    const w3 = randomUUID();
    await Promise.all(Array.from({ length: 6 }, (_, i) => issueWrite(w3, "r" + String(i))));
    const live = await t.pool.query("select count(*)::int as n from consents where write_id = $1 and used_at is null and expires_at > $2", [w3, new Date(clock.now)]);
    expect(live.rows[0].n).toBe(1);
  });

  it("hasLiveWrite와 expireWrite (거절하면 살아 있는 토큰이 없어진다)", async () => {
    const w = randomUUID();
    const { token } = await issueWrite(w);
    expect(await svc.hasLiveWrite(w)).toBe(true);
    await svc.expireWrite(w);
    expect(await svc.hasLiveWrite(w)).toBe(false);
    await expect(svc.consume(token, { userId: userA, writeId: w, payloadHash: "p1", action: "write" })).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
  });

  it("consumeThen: then은 토큰을 쓴 같은 트랜잭션(tx)을 받는다. then이 tx로 쓴 갱신은 then이 던지면 토큰 사용과 함께 되돌려진다", async () => {
    const writeId = randomUUID();
    const { token } = await issueWrite(writeId);
    const input = { userId: userA, writeId, payloadHash: "p1", action: "write" } as const;
    await expect(
      svc.consumeThen(token, input, async (tx) => {
        await tx.execute(sql`update writes set state = 'executing' where id = ${writeId}`);
        throw new Error("그다음 실패");
      }),
    ).rejects.toThrow("그다음 실패");
    expect((await t.pool.query("select state from writes where id = $1", [writeId])).rows[0].state).toBe("proposed");
    expect((await t.pool.query("select used_at from consents where write_id = $1 and token_hash <> ''", [writeId])).rows.every((r) => r.used_at === null)).toBe(true);
    // 같은 토큰으로 다시 하면 그대로 되고, 이번에는 둘 다 남는다
    const done = await svc.consumeThen(token, input, async (tx) => {
      await tx.execute(sql`update writes set state = 'executing' where id = ${writeId}`);
      // 같은 트랜잭션 밖(다른 연결)에서는 아직 안 보인다 (커밋 전)
      expect((await t.pool.query("select state from writes where id = $1", [writeId])).rows[0].state).toBe("proposed");
      return "ok";
    });
    expect(done.value).toBe("ok");
    expect((await t.pool.query("select state from writes where id = $1", [writeId])).rows[0].state).toBe("executing");
    await expect(svc.consume(token, input)).rejects.toMatchObject({ code: "CONSENT_USED" });
  });

  it("DB도 막는다: 대상이 둘이거나 없거나 행동과 대상 종류가 어긋난 행은 못 넣는다", async () => {
    const writeRow = randomUUID();
    await t.pool.query("insert into writes (id, user_id, service_id, action, payload, payload_hash, state) values ($1, $2, 'google-calendar', 'create_event', '{}', 'h', 'proposed')", [writeRow, userA]);
    const base = "insert into consents (id, user_id, errand_id, write_id, action, token_hash, payload_hash, expires_at) values ($1,$2,$3,$4,$5,$6,'h', now())";
    const bad: Array<[string | null, string | null, string]> = [
      [errand, writeRow, "pay"],
      [null, null, "pay"],
      [null, writeRow, "pay"],
      [errand, null, "write"],
    ];
    for (const [i, [e, w, a]] of bad.entries()) {
      await expect(t.pool.query(base, [randomUUID(), userA, e, w, a, "bad-" + String(i)])).rejects.toThrow(/consents_(one_target|write_action)/);
    }
  });
});
