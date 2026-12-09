import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db, DbTx } from "../../db/db.module";
import { consents, errands } from "../../db/schema";

/** 트랜잭션 안에서 던져 되돌리는 표지 (눌린 카드는 바꾸지 않는다). */
class PressedSignal extends Error {}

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
      if (row.writeId !== undefined && row.writeId !== null) {
        // 쓰기 토큰: 같은 `writeId`의 발급을 줄 세운다 (조언 잠금, 이 트랜잭션이 끝나면 풀린다). 같은 쓰기의 앞선 안 쓴 토큰은 만료
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"consent-write:" + row.writeId}, 0))`);
        await tx
          .update(consents)
          .set({ expiresAt: now })
          .where(and(eq(consents.writeId, row.writeId), isNull(consents.usedAt), gt(consents.expiresAt, now)));
        await tx.insert(consents).values(row);
        return;
      }
      if (row.errandId === undefined || row.errandId === null) throw new Error("consents: 심부름도 쓰기도 아닌 토큰");
      // 같은 심부름의 발급을 줄 세운다: 심부름 행을 잠가서 동시에 낸 카드 둘이 서로의 토큰을 못 보고 둘 다 살아 있는 일이 없게 한다
      await tx.select({ id: errands.id }).from(errands).where(eq(errands.id, row.errandId)).for("update");
      await tx
        .update(consents)
        .set({ expiresAt: now })
        .where(and(eq(consents.errandId, row.errandId), isNull(consents.usedAt), gt(consents.expiresAt, now)));
      await tx.insert(consents).values(row);
    });
  }

  async hasLiveWrite(writeId: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .select({ id: consents.id })
      .from(consents)
      .where(and(eq(consents.writeId, writeId), isNull(consents.usedAt), gt(consents.expiresAt, now)))
      .limit(1);
    return rows.length > 0;
  }

  /** 이 심부름의 이 행동의 아직 안 쓰고 안 지난 토큰을 지금 만료시킨다 (카드 내용이 바뀌기 전에 옛 카드를 죽인다). 만료시킨 수. */
  async expireLive(errandId: string, action: string, now: Date): Promise<number> {
    const rows = await this.db
      .update(consents)
      .set({ expiresAt: now })
      .where(and(eq(consents.errandId, errandId), eq(consents.action, action), isNull(consents.usedAt), gt(consents.expiresAt, now)))
      .returning({ id: consents.id });
    return rows.length;
  }

  async expireWrite(writeId: string, now: Date): Promise<void> {
    await this.db
      .update(consents)
      .set({ expiresAt: now })
      .where(and(eq(consents.writeId, writeId), isNull(consents.usedAt), gt(consents.expiresAt, now)));
  }

  /**
   * 결제 카드의 견적을 한 트랜잭션에서 바꾼다 (옵션 바꾸기, DR-70). 심부름 행을 잠근 채로:
   * 1) 확인 대기가 아니거나 저장된 견적 해시가 호출자가 본 것과 다르면 `stale` (동시에 다른 바꾸기가 먼저 끝났다).
   * 2) 살아 있는 pay 토큰을 먼저 만료시킨다 (누르고 있는 토큰이 있으면 그 행 잠금에서 기다린다, 끝난 뒤 쓴 것으로 보인다).
   * 3) 이 내용(현재 해시)의 가장 최근 pay 토큰이 이미 쓰였으면 `pressed`로 되돌린다 (롤백이라 1)의 만료도 없던 일, 거절이 토큰을 태우지 않는다).
   *    쓴 뒤 다시 낸 새 토큰(지갑 허가, 잔액 부족 뒤)이 가장 최근이면 막지 않는다.
   * 4) 견적과 금액을 바꾼다.
   */
  async reviseQuoteGuarded(args: {
    errandId: string;
    expectedQuoteHash: string;
    payloadHashOf: (row: typeof errands.$inferSelect) => string;
    quote: unknown;
    amount: bigint;
    now: Date;
  }): Promise<"ok" | "stale" | "pressed"> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(errands).where(eq(errands.id, args.errandId)).for("update");
      const hash = (row?.quoteJson as { quoteHash?: unknown } | null | undefined)?.quoteHash;
      if (row === undefined || row.status !== "awaiting_confirm" || hash !== args.expectedQuoteHash) return "stale";
      await tx
        .update(consents)
        .set({ expiresAt: args.now })
        .where(and(eq(consents.errandId, args.errandId), eq(consents.action, "pay"), isNull(consents.usedAt), gt(consents.expiresAt, args.now)));
      const [latest] = await tx
        .select({ usedAt: consents.usedAt })
        .from(consents)
        .where(and(eq(consents.errandId, args.errandId), eq(consents.action, "pay"), eq(consents.payloadHash, args.payloadHashOf(row))))
        .orderBy(desc(consents.id))
        .limit(1);
      if (latest?.usedAt !== null && latest !== undefined) {
        throw new PressedSignal();
      }
      await tx.update(errands).set({ quoteJson: args.quote, amount: args.amount, updatedAt: new Date() }).where(eq(errands.id, args.errandId));
      return "ok";
    }).catch((e: unknown) => {
      if (e instanceof PressedSignal) return "pressed" as const;
      throw e;
    });
  }

  /** 아직 안 쓰고 안 지난 토큰이 있나 (카드가 아직 살아 있나). */
  async hasLive(errandId: string, action: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .select({ id: consents.id })
      .from(consents)
      .where(and(eq(consents.errandId, errandId), eq(consents.action, action), isNull(consents.usedAt), gt(consents.expiresAt, now)))
      .limit(1);
    return rows.length > 0;
  }

  /**
   * 트랜잭션 안에서 행을 잠그고 읽은 뒤 `run`이 판정하고 `markUsed`로 사용 처리한다. 한 번만 성공한다.
   * `run`은 그 트랜잭션(`tx`)도 받는다: 토큰을 쓴 것과 함께 묶어야 하는 갱신은 이 `tx`로 한다 (따로 연결을 쓰면 한쪽만 남을 수 있다).
   */
  async withLockedToken<T>(tokenHash: string, run: (row: ConsentRow | undefined, markUsed: (at: Date) => Promise<void>, tx: DbTx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(consents).where(eq(consents.tokenHash, tokenHash)).for("update");
      return run(
        row,
        async (at) => {
          await tx.update(consents).set({ usedAt: at }).where(eq(consents.tokenHash, tokenHash));
        },
        tx,
      );
    });
  }

  /** 만료 시각이 `before`보다 앞선 행을 지운다. 지운 수를 돌려준다. */
  async deleteExpiredBefore(before: Date): Promise<number> {
    const deleted = await this.db.delete(consents).where(lt(consents.expiresAt, before)).returning({ id: consents.id });
    return deleted.length;
  }
}
