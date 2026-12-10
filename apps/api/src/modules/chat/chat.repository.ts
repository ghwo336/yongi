import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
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

  /**
   * 그 심부름의 가장 최근 확인 카드 사건(`confirm_card`) 하나를 `card`로 바꾼다 (주문 옵션 바꾸기: 같은 카드가 새 값을 갖는다, DR-70). 없으면 false.
   * 다른 사용자의 행은 건드리지 않는다. 사건 id와 순서는 그대로다.
   */
  async replaceLatestCard(userId: string, errandId: string, card: unknown): Promise<boolean> {
    const rows = await this.db.execute(sql`
      update ${chatMessages} set content_json = ${JSON.stringify({ type: "confirm_card", card })}::jsonb
      where id = (
        select id from ${chatMessages}
        where user_id = ${userId} and role = 'yongi' and content_json->>'type' = 'confirm_card' and content_json->'card'->>'errandId' = ${errandId}
        order by id desc limit 1
      ) returning id`);
    return (rows.rowCount ?? 0) > 0;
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

  /** 이 사용자가 `replyTo`로 보낸 말이 있는 물음 id들 (인용 카드의 "답을 전했어요", 어느 기기에서 보냈든 같다). 저장된 말만 센다 (실패한 답은 저장되지 않는다). */
  async repliedQuestionIds(userId: string, questionIds: readonly string[]): Promise<Set<string>> {
    if (questionIds.length === 0) return new Set();
    const replyTo = sql<string>`${chatMessages.contentJson}->>'replyTo'`;
    const rows = await this.db
      .select({ replyTo })
      .from(chatMessages)
      .where(and(eq(chatMessages.userId, userId), eq(chatMessages.role, "user"), inArray(replyTo, [...questionIds])));
    return new Set(rows.map((r) => r.replyTo));
  }

  async removeAllOf(userId: string): Promise<void> {
    await this.db.delete(chatMessages).where(eq(chatMessages.userId, userId));
  }
}
