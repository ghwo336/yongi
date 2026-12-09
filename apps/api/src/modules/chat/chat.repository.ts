import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { chatMessages } from "../../db/schema";

export type ChatRow = typeof chatMessages.$inferSelect;

@Injectable()
export class ChatRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** (user_id, client_message_id)가 겹치면 만들지 않고 undefined (멱등). */
  async insert(row: typeof chatMessages.$inferInsert): Promise<ChatRow | undefined> {
    const [inserted] = await this.db.insert(chatMessages).values(row).onConflictDoNothing().returning();
    return inserted;
  }

  async findById(id: string): Promise<ChatRow | undefined> {
    const [row] = await this.db.select().from(chatMessages).where(eq(chatMessages.id, id));
    return row;
  }

  /** Postgres NOTIFY (다른 프로세스의 스트림에 알린다). 채널 이름은 상수, 내용은 바인딩 값이다. */
  async notify(channel: string, payload: string): Promise<void> {
    await this.db.execute(sql`select pg_notify(${channel}, ${payload})`);
  }

  async findByClientId(userId: string, clientMessageId: string): Promise<ChatRow | undefined> {
    const [row] = await this.db.select().from(chatMessages).where(and(eq(chatMessages.userId, userId), eq(chatMessages.clientMessageId, clientMessageId)));
    return row;
  }

  /** 사용자 말 행에 `stopped: true`를 합쳐 적는다 (DR-94). 사용자 말 행(role user)에만, 두 번 불러도 같다. */
  async markUserStopped(userId: string, clientMessageId: string): Promise<void> {
    await this.db
      .update(chatMessages)
      .set({ contentJson: sql`${chatMessages.contentJson} || '{"stopped": true}'::jsonb` })
      .where(and(eq(chatMessages.userId, userId), eq(chatMessages.clientMessageId, clientMessageId), eq(chatMessages.role, "user")));
  }

  /** 최신 쪽부터 `limit`개 (cursor가 있으면 그 id보다 오래된 것). */
  async latest(userId: string, before: string | undefined, limit: number): Promise<ChatRow[]> {
    const conditions = [eq(chatMessages.userId, userId)];
    if (before !== undefined) conditions.push(lt(chatMessages.id, before));
    return this.db.select().from(chatMessages).where(and(...conditions)).orderBy(desc(chatMessages.id)).limit(limit);
  }

  /** `since` 뒤의 것을 오래된 순서로. */
  async after(userId: string, since: string, limit: number): Promise<ChatRow[]> {
    return this.db.select().from(chatMessages).where(and(eq(chatMessages.userId, userId), gt(chatMessages.id, since))).orderBy(asc(chatMessages.id)).limit(limit);
  }

  async removeAllOf(userId: string): Promise<void> {
    await this.db.delete(chatMessages).where(eq(chatMessages.userId, userId));
  }
}
