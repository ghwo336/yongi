import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNotNull, lte, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { subscriptionRounds, subscriptions } from "../../db/schema";

export type SubscriptionRow = typeof subscriptions.$inferSelect;

/** subscriptions, subscription_rounds 쿼리만. 판단은 서비스에 (structure.md). */
@Injectable()
export class SubscriptionsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** 시작 카드 하나에 구독 하나: 이미 있으면 만들지 않고 undefined (사건이 두 번 와도 한 번). */
  async insert(row: typeof subscriptions.$inferInsert): Promise<SubscriptionRow | undefined> {
    const [inserted] = await this.db.insert(subscriptions).values(row).onConflictDoNothing().returning();
    return inserted;
  }

  async find(id: string): Promise<SubscriptionRow | undefined> {
    const [row] = await this.db.select().from(subscriptions).where(eq(subscriptions.id, id));
    return row;
  }

  async listOfUser(userId: string): Promise<SubscriptionRow[]> {
    return this.db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(asc(subscriptions.createdAt));
  }

  /** 회차 시각이 지난 활성 구독 (오래된 것부터). */
  async due(nowMs: number, limit: number): Promise<SubscriptionRow[]> {
    return this.db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.status, "active"), isNotNull(subscriptions.nextAt), lte(subscriptions.nextAt, new Date(nowMs))))
      .orderBy(asc(subscriptions.nextAt))
      .limit(limit);
  }

  /** 하루 전 알림이 필요한 구독: 다음 회차가 `withinMs` 안이고 아직 지나지 않았고, 그 회차를 알린 적이 없다. */
  async remindDue(nowMs: number, withinMs: number, limit: number): Promise<SubscriptionRow[]> {
    return this.db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.status, "active"),
          isNotNull(subscriptions.nextAt),
          lte(subscriptions.nextAt, new Date(nowMs + withinMs)),
          sql`${subscriptions.nextAt} > ${new Date(nowMs)}`,
          sql`${subscriptions.remindedRound} < ${subscriptions.roundsMade} + 1`,
        ),
      )
      .orderBy(asc(subscriptions.nextAt))
      .limit(limit);
  }

  /**
   * 회차 하나를 맡고 구독을 다음으로 넘긴다 (한 트랜잭션): (구독, 회차 번호) 행을 만들고, 구독의 회차 수가 아직 `roundNo - 1`일 때만 다음 시각, 남은 횟수, 상태로 바꾼다.
   * 둘 다 되면 true. 이미 맡은 회차거나 다른 쪽이 먼저 넘겼으면 false (같은 회차를 두 번 만들지 않는다).
   */
  async claimRound(sub: SubscriptionRow, roundNo: number, state: "pending" | "skipped", next: { nextAt: Date | null; remaining: number | null; status: string }): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const moved = await tx
        .update(subscriptions)
        .set({ roundsMade: roundNo, nextAt: next.nextAt, remaining: next.remaining, status: next.status, ...(next.status === "ended" ? { endedAt: new Date() } : {}) })
        .where(and(eq(subscriptions.id, sub.id), eq(subscriptions.roundsMade, roundNo - 1), eq(subscriptions.status, "active")))
        .returning({ id: subscriptions.id });
      if (moved.length === 0) return false;
      await tx.insert(subscriptionRounds).values({ subscriptionId: sub.id, roundNo, state });
      return true;
    });
  }

  async setRound(subscriptionId: string, roundNo: number, patch: { errandId?: string; state: string }): Promise<void> {
    await this.db
      .update(subscriptionRounds)
      .set({ ...(patch.errandId === undefined ? {} : { errandId: patch.errandId }), state: patch.state })
      .where(and(eq(subscriptionRounds.subscriptionId, subscriptionId), eq(subscriptionRounds.roundNo, roundNo)));
  }

  async roundOfErrand(errandId: string): Promise<{ subscriptionId: string; roundNo: number } | undefined> {
    const [row] = await this.db.select().from(subscriptionRounds).where(eq(subscriptionRounds.errandId, errandId));
    return row === undefined ? undefined : { subscriptionId: row.subscriptionId, roundNo: row.roundNo };
  }

  async openRoundErrand(subscriptionId: string): Promise<string | undefined> {
    const rows = await this.db.select().from(subscriptionRounds).where(and(eq(subscriptionRounds.subscriptionId, subscriptionId), eq(subscriptionRounds.state, "asked")));
    return rows.at(-1)?.errandId ?? undefined;
  }

  async markReminded(id: string, roundNo: number): Promise<boolean> {
    const rows = await this.db
      .update(subscriptions)
      .set({ remindedRound: roundNo })
      .where(and(eq(subscriptions.id, id), sql`${subscriptions.remindedRound} < ${roundNo}`))
      .returning({ id: subscriptions.id });
    return rows.length > 0;
  }

  async end(id: string): Promise<void> {
    await this.db.update(subscriptions).set({ status: "ended", nextAt: null, endedAt: new Date() }).where(eq(subscriptions.id, id));
  }

  async nextOfService(userId: string, serviceId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ nextAt: subscriptions.nextAt })
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), eq(subscriptions.serviceId, serviceId), eq(subscriptions.status, "active"), isNotNull(subscriptions.nextAt)))
      .orderBy(asc(subscriptions.nextAt))
      .limit(1);
    return row?.nextAt ?? null;
  }

  async removeAllOf(userId: string): Promise<void> {
    await this.db.delete(subscriptions).where(eq(subscriptions.userId, userId));
  }
}
