import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db, DbTx } from "../../db/db.module";
import { writes } from "../../db/schema";

export type WriteRow = typeof writes.$inferSelect;

/** writes 쿼리만. 판단은 서비스에 (structure.md). 상태는 한 방향으로만 가도록 갱신마다 이전 상태를 조건에 건다. */
@Injectable()
export class WritesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(row: typeof writes.$inferInsert): Promise<void> {
    await this.db.insert(writes).values(row);
  }

  async find(id: string): Promise<WriteRow | undefined> {
    const [row] = await this.db.select().from(writes).where(eq(writes.id, id));
    return row;
  }

  /** 아직 떠 있는(proposed) 같은 서비스 쓰기 카드 중 `since` 뒤에 만든 것이 있나 (연속 생성 쿨다운). */
  async hasRecentProposed(userId: string, serviceId: string, since: Date): Promise<boolean> {
    const rows = await this.db
      .select({ id: writes.id })
      .from(writes)
      .where(and(eq(writes.userId, userId), eq(writes.serviceId, serviceId), eq(writes.state, "proposed"), gt(writes.createdAt, since)))
      .orderBy(desc(writes.createdAt))
      .limit(1);
    return rows.length > 0;
  }

  /**
   * 서비스를 부르기 직전: 한 번만 성공한다 (조건부 갱신). 카드가 떠 있거나(proposed), 앞서 실패, 결과 모름이고 사람이 다시 누른 것만 실행 중으로 간다.
   * `resultAt`은 시작 시각으로 쓴다 (실행 중에 멈춘 행을 가려내는 데).
   * `tx`가 있으면 그 트랜잭션에서 한다 (확인 토큰을 쓰는 것과 한 덩어리로 되돌려진다).
   */
  async markExecuting(id: string, at: Date, tx?: DbTx): Promise<boolean> {
    const rows = await (tx ?? this.db)
      .update(writes)
      .set({ state: "executing", resultAt: at, errorText: null })
      .where(and(eq(writes.id, id), inArray(writes.state, ["proposed", "failed", "unknown"])))
      .returning({ id: writes.id });
    return rows.length > 0;
  }

  /** 실행 중인 쓰기의 끝을 적는다 (실행 중일 때만). */
  async finish(id: string, state: "sent" | "failed" | "unknown", at: Date, errorText?: string): Promise<boolean> {
    const rows = await this.db
      .update(writes)
      .set({ state, resultAt: at, errorText: errorText ?? null })
      .where(and(eq(writes.id, id), eq(writes.state, "executing")))
      .returning({ id: writes.id });
    return rows.length > 0;
  }

  /** 거절: 아직 안 끝난 쓰기(카드가 떠 있거나, 실패, 결과 모름)만. 바뀌었으면 true. */
  async decline(id: string, userId: string): Promise<boolean> {
    const rows = await this.db
      .update(writes)
      .set({ state: "declined" })
      .where(and(eq(writes.id, id), eq(writes.userId, userId), inArray(writes.state, ["proposed", "failed", "unknown"])))
      .returning({ id: writes.id });
    return rows.length > 0;
  }

  async deleteAllOf(userId: string): Promise<number> {
    const rows = await this.db.delete(writes).where(eq(writes.userId, userId)).returning({ id: writes.id });
    return rows.length;
  }
}
