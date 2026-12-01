import { Inject, Injectable } from "@nestjs/common";
import type { ErrandStatus } from "@yongi/shared";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { errandEvents, errands } from "../../db/schema";

export type ErrandRow = typeof errands.$inferSelect;
export type ErrandEventRow = typeof errandEvents.$inferSelect;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

@Injectable()
export class ErrandsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertWithEvent(row: typeof errands.$inferInsert, event: typeof errandEvents.$inferInsert): Promise<ErrandRow> {
    return this.db.transaction(async (tx) => {
      const [inserted] = await tx.insert(errands).values(row).returning();
      await tx.insert(errandEvents).values(event);
      if (inserted === undefined) throw new Error("심부름 저장 실패");
      return inserted;
    });
  }

  /** 행을 잠그고 `work`를 돌린다. 한 심부름의 이동은 줄 서서 하나씩 일어난다. */
  async withLockedErrand<T>(errandId: string, work: (row: ErrandRow | undefined, tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(errands).where(eq(errands.id, errandId)).for("update");
      return work(row, tx);
    });
  }

  /** 이동을 적용한다 (행 갱신과 사건 기록을 같은 트랜잭션에서). */
  async applyMove(
    tx: Tx,
    errandId: string,
    move: { status: string; substep: string | null; errorCode: string | null; txHash?: string; eventRow: typeof errandEvents.$inferInsert },
  ): Promise<ErrandRow> {
    const [row] = await tx
      .update(errands)
      .set({ status: move.status, substep: move.substep, errorCode: move.errorCode, updatedAt: new Date(), ...(move.txHash === undefined ? {} : { txHash: move.txHash }) })
      .where(eq(errands.id, errandId))
      .returning();
    await tx.insert(errandEvents).values(move.eventRow);
    if (row === undefined) throw new Error("심부름 갱신 실패");
    return row;
  }

  /** 상태를 두고 사건만 기록한다 (표 밖 상태에 온 체인 사건). */
  async recordOnly(tx: Tx, eventRow: typeof errandEvents.$inferInsert): Promise<void> {
    await tx.insert(errandEvents).values(eventRow);
  }

  async eventExists(tx: Tx, txHash: string, logIndex: number): Promise<boolean> {
    const rows = await tx.select({ id: errandEvents.id }).from(errandEvents).where(and(eq(errandEvents.txHash, txHash), eq(errandEvents.logIndex, logIndex)));
    return rows.length > 0;
  }

  async find(errandId: string): Promise<ErrandRow | undefined> {
    const [row] = await this.db.select().from(errands).where(eq(errands.id, errandId));
    return row;
  }

  async findOfUser(userId: string, errandId: string): Promise<ErrandRow | undefined> {
    const [row] = await this.db.select().from(errands).where(and(eq(errands.id, errandId), eq(errands.userId, userId)));
    return row;
  }

  /** id(UUID v7)는 만든 순서대로 정렬된다. 최신부터, `before` 앞의 것. */
  async listByStatuses(userId: string, statuses: readonly ErrandStatus[] | null, before: string | undefined, limit: number): Promise<ErrandRow[]> {
    const conditions = [eq(errands.userId, userId)];
    if (statuses !== null) conditions.push(inArray(errands.status, [...statuses]));
    if (before !== undefined) conditions.push(lt(errands.id, before));
    return this.db.select().from(errands).where(and(...conditions)).orderBy(desc(errands.id)).limit(limit);
  }

  async countByStatus(userId: string, status: ErrandStatus): Promise<number> {
    const [row] = await this.db.select({ n: sql<number>`count(*)::int` }).from(errands).where(and(eq(errands.userId, userId), eq(errands.status, status)));
    return row?.n ?? 0;
  }

  async anyInStatuses(userId: string, statuses: readonly ErrandStatus[]): Promise<boolean> {
    const rows = await this.db.select({ id: errands.id }).from(errands).where(and(eq(errands.userId, userId), inArray(errands.status, [...statuses]))).limit(1);
    return rows.length > 0;
  }

  async recent(userId: string, kind: string, status: ErrandStatus, limit: number): Promise<ErrandRow[]> {
    return this.db.select().from(errands).where(and(eq(errands.userId, userId), eq(errands.kind, kind), eq(errands.status, status))).orderBy(desc(errands.id)).limit(limit);
  }

  async blocked(userId: string, code: string): Promise<ErrandRow[]> {
    return this.db.select().from(errands).where(and(eq(errands.userId, userId), eq(errands.status, "blocked"), eq(errands.errorCode, code))).orderBy(desc(errands.id));
  }

  /** 돈이 움직인 사건(결제, 환불)과 그 심부름 (wallet의 최근 돈 흐름). 최신부터. */
  async moneyEvents(userId: string, limit: number): Promise<Array<{ event: ErrandEventRow; errand: ErrandRow }>> {
    const rows = await this.db
      .select({ event: errandEvents, errand: errands })
      .from(errandEvents)
      .innerJoin(errands, eq(errandEvents.errandId, errands.id))
      .where(and(eq(errands.userId, userId), inArray(errandEvents.type, ["paid", "refunded"])))
      .orderBy(desc(errandEvents.id))
      .limit(limit);
    return rows;
  }

  /** 영수증 칸(`pay`, `refund`)에 글을 합쳐 넣는다 (한 행 잠금 안에서). */
  async mergeReceipt(errandId: string, kind: "pay" | "refund", receipt: unknown): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(errands).where(eq(errands.id, errandId)).for("update");
      if (row === undefined) return;
      const current = (row.receiptJson ?? {}) as Record<string, unknown>;
      await tx.update(errands).set({ receiptJson: { ...current, [kind]: receipt }, updatedAt: new Date() }).where(eq(errands.id, errandId));
    });
  }

  async setSignRequest(errandId: string, requestId: string): Promise<void> {
    await this.db.update(errands).set({ signRequestId: requestId, updatedAt: new Date() }).where(eq(errands.id, errandId));
  }

  async replaceQuote(errandId: string, quote: unknown, amount: bigint): Promise<ErrandRow | undefined> {
    const [row] = await this.db.update(errands).set({ quoteJson: quote, amount, updatedAt: new Date() }).where(eq(errands.id, errandId)).returning();
    return row;
  }

  /** 세부 단계가 비어 있는 waiting_external 한 행을 `to`로 (원자적). 잡았으면 true. */
  async claimSubstep(errandId: string, to: string): Promise<boolean> {
    const rows = await this.db
      .update(errands)
      .set({ substep: to, updatedAt: new Date() })
      .where(and(eq(errands.id, errandId), eq(errands.status, "waiting_external"), isNull(errands.substep)))
      .returning({ id: errands.id });
    return rows.length > 0;
  }

  async waitingOnService(userId: string, serviceId: string): Promise<ErrandRow[]> {
    return this.db
      .select()
      .from(errands)
      .where(and(eq(errands.userId, userId), eq(errands.serviceId, serviceId), inArray(errands.status, ["awaiting_confirm", "blocked"])))
      .orderBy(desc(errands.id));
  }

  async eventsOf(errandId: string): Promise<ErrandEventRow[]> {
    return this.db.select().from(errandEvents).where(eq(errandEvents.errandId, errandId)).orderBy(errandEvents.id);
  }

  async removeAllOf(userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const mine = tx.select({ id: errands.id }).from(errands).where(eq(errands.userId, userId));
      await tx.delete(errandEvents).where(inArray(errandEvents.errandId, mine));
      // 심부름을 가리키는 consents는 외래 키 CASCADE
      await tx.delete(errands).where(eq(errands.userId, userId));
    });
  }
}
