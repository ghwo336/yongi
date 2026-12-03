import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { suggestions } from "../../db/schema";

export type SuggestionRow = typeof suggestions.$inferSelect;

/** suggestions 쿼리만. 판단은 서비스에 (structure.md). */
@Injectable()
export class SuggestionsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** 같은 일정(`sourceKey`)에는 제안 한 번: 이미 있으면 만들지 않고 undefined. */
  async insert(row: typeof suggestions.$inferInsert): Promise<SuggestionRow | undefined> {
    const [inserted] = await this.db.insert(suggestions).values(row).onConflictDoNothing().returning();
    return inserted;
  }

  async listNew(userId: string): Promise<SuggestionRow[]> {
    return this.db.select().from(suggestions).where(and(eq(suggestions.userId, userId), eq(suggestions.status, "new"))).orderBy(asc(suggestions.createdAt));
  }

  async findOfUser(userId: string, id: string): Promise<SuggestionRow | undefined> {
    const [row] = await this.db.select().from(suggestions).where(and(eq(suggestions.id, id), eq(suggestions.userId, userId)));
    return row;
  }

  /** `new`일 때만 다음 상태로 옮긴다 (먼저 누른 쪽이 이긴다). 옮겼으면 그 행, 아니면 undefined. */
  async claim(userId: string, id: string, to: "accepted" | "dismissed"): Promise<SuggestionRow | undefined> {
    const [row] = await this.db
      .update(suggestions)
      .set({ status: to })
      .where(and(eq(suggestions.id, id), eq(suggestions.userId, userId), eq(suggestions.status, "new")))
      .returning();
    return row;
  }

  /** 수락이 심부름을 만들지 못했을 때 되돌린다. */
  async release(id: string): Promise<void> {
    await this.db.update(suggestions).set({ status: "new" }).where(and(eq(suggestions.id, id), eq(suggestions.status, "accepted")));
  }

  async setErrand(id: string, errandId: string): Promise<void> {
    await this.db.update(suggestions).set({ errandId }).where(eq(suggestions.id, id));
  }

  async deleteAllOf(userId: string): Promise<void> {
    await this.db.delete(suggestions).where(eq(suggestions.userId, userId));
  }
}
