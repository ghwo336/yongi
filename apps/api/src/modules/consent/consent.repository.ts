import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { consents } from "../../db/schema";

export type ConsentRow = typeof consents.$inferSelect;

/** consents 쿼리만. 판단은 서비스에 (structure.md). */
@Injectable()
export class ConsentRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * 새 카드의 토큰을 넣는다. 같은 심부름에서 아직 안 쓴 앞선 토큰은 같은 트랜잭션에서 지금 만료시킨다 (카드가 바뀌면 옛 카드는 무효).
   * 이미 쓴 토큰은 그대로 둔다 (두 번 쓰면 CONSENT_USED로 답해야 한다).
   */
  async insertSupersedingOlder(row: typeof consents.$inferInsert, now: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(consents)
        .set({ expiresAt: now })
        .where(and(eq(consents.errandId, row.errandId), isNull(consents.usedAt), gt(consents.expiresAt, now)));
      await tx.insert(consents).values(row);
    });
  }

  /** 트랜잭션 안에서 행을 잠그고 읽은 뒤 `run`이 판정하고 `markUsed`로 사용 처리한다. 한 번만 성공한다. */
  async withLockedToken<T>(tokenHash: string, run: (row: ConsentRow | undefined, markUsed: (at: Date) => Promise<void>) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(consents).where(eq(consents.tokenHash, tokenHash)).for("update");
      return run(row, async (at) => {
        await tx.update(consents).set({ usedAt: at }).where(eq(consents.tokenHash, tokenHash));
      });
    });
  }

  /** 만료 시각이 `before`보다 앞선 행을 지운다. 지운 수를 돌려준다. */
  async deleteExpiredBefore(before: Date): Promise<number> {
    const deleted = await this.db.delete(consents).where(lt(consents.expiresAt, before)).returning({ id: consents.id });
    return deleted.length;
  }
}
