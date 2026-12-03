import { EventEmitter2 } from "@nestjs/event-emitter";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCalls } from "../../../test/calls-kit";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { uuidv7 } from "../../common/ids";
import { callLines, calls } from "../../db/schema";
import { CALL_LINE_RETENTION_MS, CALLS_RETENTION_CRON, JOB_CALLS_RETENTION } from "./call-limits";
import type { CallsService } from "./calls.service";

const NOW = Date.UTC(2026, 11, 5, 19, 30, 0);
const DAY = 24 * 3600_000;

describe("calls.retention: 통화 자막 30일 보관", () => {
  let t: TestDb;
  let svc: CallsService;
  const register = vi.fn();
  const clock = { nowMs: () => NOW } as never;
  let callId: string;

  beforeAll(async () => {
    t = await createTestDb();
    svc = makeCalls({ t, clock, errands: {} as never, cards: {} as never, consent: {} as never, users: {}, jobs: { register, enqueue: vi.fn() }, events: new EventEmitter2(), bridge: { fetch: vi.fn(), requests: [] } as never });
  });
  afterAll(async () => {
    await t.drop();
  });
  beforeEach(async () => {
    await t.db.delete(callLines);
    await t.db.delete(calls);
    const userId = await insertUser(t.db);
    const errandId = await insertErrand(t.db, userId, { kind: "call_shop" });
    callId = uuidv7();
    await t.db.insert(calls).values({ id: callId, userId, errandId, numberId: uuidv7(), numberLabel: "가게", toLast4: "1234", status: "ended", summaryJson: { answers: { q1: "네" } } });
  });

  const line = (seq: number, ageMs: number) => t.db.insert(callLines).values({ id: uuidv7(), callId, seq, speaker: "other", text: "줄 " + seq, at: new Date(NOW - ageMs) });
  const remaining = async () => (await t.db.select().from(callLines).orderBy(callLines.seq)).map((l) => l.seq);

  it("30일이 지난 줄만 지우고 최근 줄과 통화 행, 요약은 남긴다", async () => {
    await line(1, 31 * DAY);
    await line(2, 40 * DAY);
    await line(3, 29 * DAY);
    await line(4, 0);
    expect(await svc.purgeOldLines()).toBe(2);
    expect(await remaining()).toEqual([3, 4]);
    const [row] = await t.db.select().from(calls).where(eq(calls.id, callId));
    expect(row?.summaryJson).toEqual({ answers: { q1: "네" } });
  });

  it("경계: 정확히 30일 된 줄은 남고 1밀리초 지난 줄은 지운다. 두 번 돌려도 같다 (멱등)", async () => {
    await line(1, CALL_LINE_RETENTION_MS);
    await line(2, CALL_LINE_RETENTION_MS + 1);
    expect(await svc.purgeOldLines()).toBe(1);
    expect(await svc.purgeOldLines()).toBe(0);
    expect(await remaining()).toEqual([1]);
  });

  it("지울 것이 없으면 0, 오류 없음", async () => {
    expect(await svc.purgeOldLines()).toBe(0);
  });

  it("작업은 이름 calls.retention으로 매일 cron에 등록되고 자동 재시도하지 않는다", () => {
    svc.onModuleInit();
    expect(JOB_CALLS_RETENTION).toBe("calls.retention");
    expect(register).toHaveBeenCalledWith("calls.retention", expect.any(Function), { cron: CALLS_RETENTION_CRON, retryLimit: 0 });
    expect(CALLS_RETENTION_CRON.split(" ")[2]).toBe("*");
  });
});
