import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, gte, isNull, lt } from "drizzle-orm";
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

  /** seq가 지금 것보다 클 때만 올린다 (이미 받은 seq는 false: 멱등). */
  async claimSeq(callRef: string, seq: number): Promise<boolean> {
    const rows = await this.db.update(calls).set({ lastSeq: seq }).where(and(eq(calls.id, callRef), lt(calls.lastSeq, seq))).returning({ id: calls.id });
    return rows.length > 0;
  }

  async updateCall(callRef: string, patch: Partial<typeof calls.$inferInsert>): Promise<void> {
    await this.db.update(calls).set(patch).where(eq(calls.id, callRef));
  }

  /** 이 사용자가 이 시각 이후 시작한 통화 수 (하루 상한). 시작 못 한(error로 바로 끝난) 것도 센다. */
  async countSince(userId: string, since: Date): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(calls).where(and(eq(calls.userId, userId), gte(calls.startedAt, since)));
    return row?.n ?? 0;
  }

  async lastCallToNumber(userId: string, numberId: string): Promise<CallRow | undefined> {
    const [row] = await this.db.select().from(calls).where(and(eq(calls.userId, userId), eq(calls.numberId, numberId))).orderBy(desc(calls.startedAt)).limit(1);
    return row;
  }

  // ---- 줄
  async insertLine(row: typeof callLines.$inferInsert): Promise<void> {
    await this.db.insert(callLines).values(row);
  }

  async recentLines(callRef: string, limit: number): Promise<CallLineRow[]> {
    const rows = await this.db.select().from(callLines).where(eq(callLines.callId, callRef)).orderBy(desc(callLines.at)).limit(limit);
    return rows.reverse();
  }

  async linesOf(callRef: string): Promise<CallLineRow[]> {
    return this.db.select().from(callLines).where(eq(callLines.callId, callRef)).orderBy(asc(callLines.at));
  }
}
