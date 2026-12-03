import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, gte, isNull, lt, ne, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { allowedNumbers, callLines, calls } from "../../db/schema";

export type NumberRow = typeof allowedNumbers.$inferSelect;
export type CallRow = typeof calls.$inferSelect;
export type CallLineRow = typeof callLines.$inferSelect;

/** 쿼리만 (structure.md). 번호 목록, 통화, 통화 줄. */
@Injectable()
export class CallsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  // ---- 번호 목록
  async listNumbers(): Promise<NumberRow[]> {
    return this.db.select().from(allowedNumbers).orderBy(asc(allowedNumbers.createdAt));
  }

  async findNumber(id: string): Promise<NumberRow | undefined> {
    const [row] = await this.db.select().from(allowedNumbers).where(eq(allowedNumbers.id, id));
    return row;
  }

  async findNumberByPlace(placeRef: string): Promise<NumberRow | undefined> {
    const [row] = await this.db.select().from(allowedNumbers).where(and(eq(allowedNumbers.placeRef, placeRef), eq(allowedNumbers.active, true)));
    return row;
  }

  async findNumberByHash(hash: string): Promise<NumberRow | undefined> {
    const [row] = await this.db.select().from(allowedNumbers).where(eq(allowedNumbers.e164Hash, hash));
    return row;
  }

  /** 같은 번호(해시)면 만들지 않고 undefined. */
  async insertNumber(row: typeof allowedNumbers.$inferInsert): Promise<NumberRow | undefined> {
    const [inserted] = await this.db.insert(allowedNumbers).values(row).onConflictDoNothing().returning();
    return inserted;
  }

  async updateNumber(id: string, patch: Partial<Pick<NumberRow, "active" | "label" | "placeRef">>): Promise<NumberRow | undefined> {
    const [row] = await this.db.update(allowedNumbers).set(patch).where(eq(allowedNumbers.id, id)).returning();
    return row;
  }

  // ---- 통화
  async insertCall(row: typeof calls.$inferInsert): Promise<void> {
    await this.db.insert(calls).values(row);
  }

  async findCall(callRef: string): Promise<CallRow | undefined> {
    const [row] = await this.db.select().from(calls).where(eq(calls.id, callRef));
    return row;
  }

  async findCallByErrand(errandId: string): Promise<CallRow | undefined> {
    const [row] = await this.db.select().from(calls).where(eq(calls.errandId, errandId)).orderBy(desc(calls.startedAt)).limit(1);
    return row;
  }

  async activeCallsOf(userId: string): Promise<CallRow[]> {
    return this.db.select().from(calls).where(and(eq(calls.userId, userId), isNull(calls.endedAt)));
  }

  /**
   * 사건 하나를 처리하는 동안 그 통화에 잠금을 걸고(같은 사건이 동시에 두 번 와도 하나씩), 아직 처리하지 않은 seq일 때만 `apply`를 돌리고,
   * `apply`가 끝난 **뒤에** seq를 받은 것으로 센다. `apply`가 던지면 seq는 그대로라 같은 사건이 다시 오면 다시 처리된다 (끝났다는 사건이 사라지지 않는다).
   * 처리했으면 true, 이미 처리한 seq면 false.
   */
  async withSeq(callRef: string, seq: number, apply: () => Promise<void>): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"calls:seq:" + callRef}))`);
      const [row] = await tx.select({ last: calls.lastSeq }).from(calls).where(eq(calls.id, callRef));
      if (row === undefined || seq <= row.last) return false;
      await apply();
      await tx.update(calls).set({ lastSeq: seq }).where(eq(calls.id, callRef));
      return true;
    });
  }

  /**
   * 통화 행을 검사와 함께 한 번에 만든다: 사용자와 번호에 거는 advisory lock 아래에서 진행 중 통화(사용자, 같은 번호), 하루 상한, 같은 곳 간격을 다시 보고
   * 통과할 때만 넣는다. 동시에 온 두 요청이 둘 다 통과하지 못한다. 막히면 코드를 돌려준다 (같은 번호 진행 중, 사용자 진행 중, 간격은 CALL_COOLDOWN).
   */
  async insertCallGuarded(
    row: typeof calls.$inferInsert,
    guard: { dayFrom: Date; dayTo: Date; dailyCap: number; gapMs: number; now: Date; activeAfter: Date },
  ): Promise<"CALL_DAILY_CAP" | "CALL_COOLDOWN" | null> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"calls:user:" + row.userId}))`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"calls:number:" + row.numberId}))`);
      const active = (cond: ReturnType<typeof and>) => tx.select({ n: count() }).from(calls).where(and(isNull(calls.endedAt), gte(calls.startedAt, guard.activeAfter), cond));
      const [mine] = await active(eq(calls.userId, row.userId));
      if ((mine?.n ?? 0) > 0) return "CALL_COOLDOWN";
      const [same] = await active(eq(calls.numberId, row.numberId));
      if ((same?.n ?? 0) > 0) return "CALL_COOLDOWN";
      const [day] = await tx.select({ n: count() }).from(calls).where(and(eq(calls.userId, row.userId), gte(calls.startedAt, guard.dayFrom), lt(calls.startedAt, guard.dayTo)));
      if ((day?.n ?? 0) >= guard.dailyCap) return "CALL_DAILY_CAP";
      const [last] = await tx.select().from(calls).where(and(eq(calls.userId, row.userId), eq(calls.numberId, row.numberId), ne(calls.id, row.id))).orderBy(desc(calls.startedAt)).limit(1);
      if (last !== undefined && guard.now.getTime() - last.startedAt.getTime() < guard.gapMs) return "CALL_COOLDOWN";
      await tx.insert(calls).values(row);
      return null;
    });
  }

  /**
   * 통화 요약 칸(`summary_json`)을 행 잠금 아래서 읽고 고쳐 쓴다 (동시에 오는 사건과 사용자 답이 서로 덮어쓰지 않게). `fn`이 새 값과 돌려줄 값을 낸다.
   */
  async updateSummary<T>(callRef: string, fn: (summary: Record<string, unknown>) => { next: Record<string, unknown>; result: T }): Promise<T | undefined> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select({ s: calls.summaryJson }).from(calls).where(eq(calls.id, callRef)).for("update");
      if (row === undefined) return undefined;
      const out = fn((row.s ?? {}) as Record<string, unknown>);
      await tx.update(calls).set({ summaryJson: out.next }).where(eq(calls.id, callRef));
      return out.result;
    });
  }

  /**
   * 통화에 한 번만 보낼 요청(넘기기, 끊기)의 표시를 원자적으로 잡는다. 잡았으면 true, 이미 잡혀 있으면 false (두 번째 요청은 보내지 않는다).
   * 보내기가 실패하면 `releaseFlag`로 풀어 다시 보낼 수 있게 한다. 표시는 통화 요약 칸(`summary_json`)에 둔다.
   */
  async claimFlag(callRef: string, flag: "handoffRequested" | "hangupRequested"): Promise<boolean> {
    const rows = await this.db
      .update(calls)
      .set({ summaryJson: sql`jsonb_set(coalesce(${calls.summaryJson}, '{}'::jsonb), ${"{" + flag + "}"}, 'true'::jsonb)` })
      .where(and(eq(calls.id, callRef), sql`coalesce(${calls.summaryJson}->>${flag}, 'false') <> 'true'`))
      .returning({ id: calls.id });
    return rows.length > 0;
  }

  async releaseFlag(callRef: string, flag: "handoffRequested" | "hangupRequested"): Promise<void> {
    await this.db.update(calls).set({ summaryJson: sql`coalesce(${calls.summaryJson}, '{}'::jsonb) - ${flag}::text` }).where(eq(calls.id, callRef));
  }

  async updateCall(callRef: string, patch: Partial<typeof calls.$inferInsert>): Promise<void> {
    await this.db.update(calls).set(patch).where(eq(calls.id, callRef));
  }

  /** 이 사용자가 [from, to) 사이에 시작한 통화 수 (하루 상한). 시작 못 한(error로 바로 끝난) 것도 센다. */
  async countBetween(userId: string, from: Date, to: Date): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(calls).where(and(eq(calls.userId, userId), gte(calls.startedAt, from), lt(calls.startedAt, to)));
    return row?.n ?? 0;
  }

  /** 끝났다는 사건이 없고 `after` 이후 시작한 통화 (진행 중으로 센다). 사용자 전체 또는 번호 하나. */
  async countActive(filter: { userId?: string; numberId?: string }, after: Date): Promise<number> {
    const conds = [isNull(calls.endedAt), gte(calls.startedAt, after)];
    if (filter.userId !== undefined) conds.push(eq(calls.userId, filter.userId));
    if (filter.numberId !== undefined) conds.push(eq(calls.numberId, filter.numberId));
    const [row] = await this.db.select({ n: count() }).from(calls).where(and(...conds));
    return row?.n ?? 0;
  }

  async lastCallToNumber(userId: string, numberId: string): Promise<CallRow | undefined> {
    const [row] = await this.db.select().from(calls).where(and(eq(calls.userId, userId), eq(calls.numberId, numberId))).orderBy(desc(calls.startedAt)).limit(1);
    return row;
  }

  // ---- 줄
  /** 같은 (통화, seq)는 한 번만 (사건을 다시 처리해도 줄이 늘지 않는다). */
  /** 기준 시각보다 오래된 자막 줄을 지우고 지운 줄 수를 돌려준다 (통화 행과 요약은 건드리지 않는다). */
  async deleteLinesBefore(cutoff: Date): Promise<number> {
    const deleted = await this.db.delete(callLines).where(lt(callLines.at, cutoff)).returning({ id: callLines.id });
    return deleted.length;
  }

  async insertLine(row: typeof callLines.$inferInsert): Promise<void> {
    await this.db.insert(callLines).values(row).onConflictDoNothing();
  }

  async recentLines(callRef: string, limit: number): Promise<CallLineRow[]> {
    const rows = await this.db.select().from(callLines).where(eq(callLines.callId, callRef)).orderBy(desc(callLines.at)).limit(limit);
    return rows.reverse();
  }

  async linesOf(callRef: string): Promise<CallLineRow[]> {
    return this.db.select().from(callLines).where(eq(callLines.callId, callRef)).orderBy(asc(callLines.at));
  }
}
