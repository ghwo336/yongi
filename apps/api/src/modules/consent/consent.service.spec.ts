import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { testConfig } from "../../../test/config";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { keyedHash } from "../../common/crypto";
import { consents } from "../../db/schema";
import { JobsService } from "../jobs/jobs.service";
import { ConsentRepository } from "./consent.repository";
import { CONSENT_RETENTION_MS, CONSENT_TTL_MS, ConsentService } from "./consent.service";

describe("ConsentService (확인 토큰, 실제 Postgres)", () => {
  let t: TestDb;
  let svc: ConsentService;
  let jobs: JobsService;
  const clock = { now: 1_800_000_000_000, nowMs() { return this.now; } };
  let userA: string;
  let userB: string;
  let errand1: string;
  let errand2: string;

  beforeAll(async () => {
    t = await createTestDb();
    jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    svc = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs);
    userA = await insertUser(t.db);
    userB = await insertUser(t.db);
    errand1 = await insertErrand(t.db, userA);
    errand2 = await insertErrand(t.db, userA);
  });
  afterAll(async () => {
    await jobs.onApplicationShutdown();
    await t.drop();
  });

  const issue = (action: "pay" | "call" | "cancel" | "limit" = "pay", payloadHash = "hash-1") =>
    svc.issue({ userId: userA, errandId: errand1, action, payloadHash });

  it("발급: 토큰 원문은 저장하지 않고 해시만, 만료는 행동마다 (결제 5분, 한도 10분)", async () => {
    for (const action of ["pay", "call", "cancel", "limit"] as const) {
      const { token, expiresAtMs } = await issue(action);
      expect(expiresAtMs).toBe(clock.now + CONSENT_TTL_MS[action]);
      const rows = await t.db.select().from(consents);
      expect(rows.some((r) => r.tokenHash === token)).toBe(false);
      expect(JSON.stringify(rows)).not.toContain(token);
    }
    expect(CONSENT_TTL_MS).toEqual({ pay: 300_000, call: 300_000, cancel: 300_000, limit: 600_000, peer: 7_200_000, write: 600_000 });
  });

  it("맞는 사용자, 심부름, 해시면 한 번 통과하고 행동을 돌려준다", async () => {
    const { token } = await issue("call", "h-ok");
    const ok = await svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "h-ok", action: "call" });
    expect(ok.action).toBe("call");
    const [row] = await t.db.select().from(consents).where(eq(consents.id, ok.consentId));
    expect(row?.usedAt).not.toBeNull();
  });

  it("다른 사용자의 토큰은 CONSENT_INVALID", async () => {
    const { token } = await issue();
    await expect(svc.consume(token, { userId: userB, errandId: errand1, payloadHash: "hash-1" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    // 남의 시도가 토큰을 태우지 않는다: 본인은 여전히 쓸 수 있다
    await expect(svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "hash-1" })).resolves.toBeDefined();
  });

  it("다른 심부름의 토큰은 CONSENT_INVALID", async () => {
    const { token } = await issue();
    await expect(svc.consume(token, { userId: userA, errandId: errand2, payloadHash: "hash-1" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
  });

  it("카드 내용이 바뀌면(해시 다름) CONSENT_INVALID, 옛 토큰은 새 해시로 못 쓴다", async () => {
    const { token } = await issue("pay", "price-9000");
    await expect(svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "price-9500" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
  });

  it("행동이 다르면 CONSENT_INVALID (결제 토큰으로 취소 못 한다)", async () => {
    const { token } = await issue("pay", "same");
    await expect(svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "same", action: "cancel" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
  });

  it("없는 토큰은 CONSENT_INVALID", async () => {
    await expect(svc.consume("nope", { userId: userA, errandId: errand1, payloadHash: "x" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
  });

  it("만료되면 CONSENT_EXPIRED (정확히 만료 시각부터)", async () => {
    const { token, expiresAtMs } = await issue();
    clock.now = expiresAtMs - 1;
    const early = await issue("pay", "early");
    clock.now = expiresAtMs;
    await expect(svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "hash-1" })).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
    // 아직 안 지난 다른 토큰은 통과 (시계를 되돌려 확인)
    clock.now = expiresAtMs - 1;
    await expect(svc.consume(early.token, { userId: userA, errandId: errand1, payloadHash: "early" })).resolves.toBeDefined();
    clock.now = 1_800_000_000_000;
  });

  it("같은 심부름에 새 카드를 내면 아직 안 쓴 앞선 토큰은 만료된다 (쓴 토큰은 그대로 USED, 다른 심부름은 그대로)", async () => {
    const e = await insertErrand(t.db, userA);
    const first = await svc.issue({ userId: userA, errandId: e, action: "pay", payloadHash: "v1" });
    const used = await svc.issue({ userId: userA, errandId: e, action: "pay", payloadHash: "v2" });
    await svc.consume(used.token, { userId: userA, errandId: e, payloadHash: "v2" });
    await expect(svc.consume(first.token, { userId: userA, errandId: e, payloadHash: "v1" })).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
    const third = await svc.issue({ userId: userA, errandId: e, action: "pay", payloadHash: "v3" });
    await expect(svc.consume(used.token, { userId: userA, errandId: e, payloadHash: "v2" })).rejects.toMatchObject({ code: "CONSENT_USED" });
    const otherErrand = await insertErrand(t.db, userA);
    const keep = await svc.issue({ userId: userA, errandId: otherErrand, action: "pay", payloadHash: "k" });
    await svc.issue({ userId: userA, errandId: e, action: "pay", payloadHash: "v4" });
    await expect(svc.consume(third.token, { userId: userA, errandId: e, payloadHash: "v3" })).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
    await expect(svc.consume(keep.token, { userId: userA, errandId: otherErrand, payloadHash: "k" })).resolves.toBeDefined();
  });

  it("같은 심부름에 동시에 카드를 여럿 내도 살아 있는 토큰은 하나 (발급을 줄 세운다)", async () => {
    const e = await insertErrand(t.db, userA);
    for (let round = 0; round < 3; round += 1) {
      const issued = await Promise.all(Array.from({ length: 8 }, (_, i) => svc.issue({ userId: userA, errandId: e, action: "pay", payloadHash: "r" + round + "-" + i })));
      const results = await Promise.allSettled(
        issued.map((tk, i) => svc.consume(tk.token, { userId: userA, errandId: e, payloadHash: "r" + round + "-" + i })),
      );
      const live = results.filter((r) => r.status === "fulfilled").length;
      // 쓰기 전에 모두 발급이 끝난 뒤이므로 마지막으로 발급된 하나만 살아 있다
      expect(live).toBe(1);
    }
    const open = await t.pool.query("select count(*)::int as n from consents where errand_id = $1 and used_at is null and expires_at > $2", [e, new Date(clock.now)]);
    expect(open.rows[0].n).toBe(0);
  });

  it("해시는 도메인마다 다르다 (세션 해시를 확인 토큰으로 내밀 수 없다)", () => {
    const a = keyedHash("secret", "session", "token");
    const b = keyedHash("secret", "consent", "token");
    expect(a).not.toBe(b);
    expect(a).toBe(keyedHash("secret", "session", "token"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(keyedHash("other", "session", "token")).not.toBe(a);
  });

  it("두 번 쓰면 두 번째는 CONSENT_USED", async () => {
    const { token } = await issue();
    await svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "hash-1" });
    await expect(svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "hash-1" })).rejects.toMatchObject({ code: "CONSENT_USED" });
  });

  it("동시에 여럿이 써도 한 번만 성공한다", async () => {
    const { token } = await issue("pay", "race");
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => svc.consume(token, { userId: userA, errandId: errand1, payloadHash: "race" })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const codes = results.filter((r) => r.status === "rejected").map((r) => (r as PromiseRejectedResult).reason.code);
    expect(codes).toEqual(Array(5).fill("CONSENT_USED"));
  });

  it("consent.expire: 만료 뒤 보관 시간이 지난 행만 지운다 (두 번 돌려도 같다)", async () => {
    await t.pool.query("delete from consents");
    const old = await issue("pay", "old");
    clock.now += CONSENT_TTL_MS.pay + 1;
    const recent = await issue("pay", "recent");
    clock.now += CONSENT_RETENTION_MS;
    expect(await svc.expire()).toBe(1);
    expect(await svc.expire()).toBe(0);
    const left = await t.db.select().from(consents);
    expect(left).toHaveLength(1);
    expect(left[0]?.payloadHash).toBe("recent");
    expect(old.token).not.toBe(recent.token);
    clock.now = 1_800_000_000_000;
  });

  it("작업 consent.expire를 등록한다 (매분)", () => {
    const registered: Array<{ name: string; cron?: string }> = [];
    const fake = { register: (name: string, _h: unknown, o?: { cron?: string }) => registered.push({ name, ...(o?.cron === undefined ? {} : { cron: o.cron }) }) } as unknown as JobsService;
    new ConsentService(new ConsentRepository(t.db), testConfig(), clock, fake).onModuleInit();
    expect(registered).toEqual([{ name: "consent.expire", cron: "* * * * *" }]);
  });

  it("심부름이 지워지면 그 토큰도 같이 지워진다 (ON DELETE CASCADE)", async () => {
    const e = await insertErrand(t.db, userA);
    await svc.issue({ userId: userA, errandId: e, action: "pay", payloadHash: "c" });
    await t.pool.query("delete from errands where id = $1", [e]);
    const rows = await t.pool.query("select 1 from consents where errand_id = $1", [e]);
    expect(rows.rowCount).toBe(0);
  });
});
