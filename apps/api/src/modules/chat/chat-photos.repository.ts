import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import type { UserMessage } from "@yongi/shared";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { chatMessages, chatPhotos } from "../../db/schema";
import type { ChatRow } from "./chat.repository";

export type ChatPhotoRow = typeof chatPhotos.$inferSelect;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** 대화 사진 쿼리만 (업무 규칙은 ChatPhotosService). */
@Injectable()
export class ChatPhotosRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** 이 사용자가 한 시간, 하루 안에 올린 장수 (지워진 것도 올린 시각이 지난 24시간 안이면 아직 행이 있다: 안 보낸 사진은 24시간 뒤 지운다). */
  async uploadCounts(userId: string, nowMs: number): Promise<{ hour: number; day: number }> {
    const r = await this.db.execute(sql`
      select count(*) filter (where created_at >= ${new Date(nowMs - HOUR_MS)})::int as hour, count(*)::int as day
      from chat_photos where user_id = ${userId} and created_at >= ${new Date(nowMs - DAY_MS)}`);
    const row = r.rows[0] as { hour: number; day: number } | undefined;
    return { hour: row?.hour ?? 0, day: row?.day ?? 0 };
  }

  /**
   * 속도 제한을 잠금 안에서 다시 보고 올린 사진 행을 넣는다 (같은 사용자의 동시 올리기가 제한을 넘기지 못하게).
   * 넘으면 false (넣지 않는다).
   */
  async insertWithinLimit(row: typeof chatPhotos.$inferInsert, nowMs: number, perHour: number, perDay: number): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"chat_photos:" + row.userId}))`);
      const r = await tx.execute(sql`
        select count(*) filter (where created_at >= ${new Date(nowMs - HOUR_MS)})::int as hour, count(*)::int as day
        from chat_photos where user_id = ${row.userId} and created_at >= ${new Date(nowMs - DAY_MS)}`);
      const c = r.rows[0] as { hour: number; day: number } | undefined;
      if ((c?.hour ?? 0) >= perHour || (c?.day ?? 0) >= perDay) return false;
      await tx.insert(chatPhotos).values(row);
      return true;
    });
  }

  async byIds(ids: readonly string[]): Promise<ChatPhotoRow[]> {
    if (ids.length === 0) return [];
    return this.db.select().from(chatPhotos).where(inArray(chatPhotos.id, [...ids]));
  }

  async find(id: string): Promise<ChatPhotoRow | undefined> {
    const [row] = await this.db.select().from(chatPhotos).where(eq(chatPhotos.id, id));
    return row;
  }

  /**
   * 사용자 말을 저장하면서 사진을 붙인다 (한 트랜잭션). 같은 (user, clientMessageId)가 이미 있으면 아무것도 하지 않고 undefined.
   * 사진은 내 것이고 아직 안 붙었고 보관 기간이 안 지난 것만 (아니면 CHAT_PHOTO_INVALID, 말도 저장되지 않는다).
   * 말의 내용에 사진 장수 정보(id, w, h)를 함께 적는다: 사진 행이 30일 뒤 지워져도 기록은 "지난 사진" 자리를 그릴 수 있다 (url은 읽을 때 채운다).
   */
  async insertUserMessageWithPhotos(
    chat: { id: string; userId: string; clientMessageId: string | null; message: UserMessage },
    photoIds: readonly string[],
    nowMs: number,
    sentTtlMs: number,
  ): Promise<ChatRow | undefined> {
    return this.db.transaction(async (tx) => {
      // 같은 사진을 두 말이 동시에 붙이지 못하게 사진 행을 잠근다
      const rows = await tx.select().from(chatPhotos).where(inArray(chatPhotos.id, [...photoIds])).for("update");
      const byId = new Map(rows.map((r) => [r.id, r]));
      const ordered = photoIds.map((id) => byId.get(id));
      const bad = (why: string): AppError => new AppError("CHAT_PHOTO_INVALID", why, { field: "photoIds" });
      const snapshot: { id: string; w: number; h: number; url: null }[] = [];
      for (const r of ordered) {
        if (r === undefined || r.userId !== chat.userId) throw bad("내가 올린 사진이 아니다");
        if (r.messageId !== null) throw bad("이미 보낸 사진이다");
        if (r.expiresAt.getTime() <= nowMs) throw bad("올린 지 오래된 사진이다");
        snapshot.push({ id: r.id, w: r.w, h: r.h, url: null });
      }
      const [inserted] = await tx
        .insert(chatMessages)
        .values({ id: chat.id, userId: chat.userId, role: "user", contentJson: { ...chat.message, photos: snapshot }, clientMessageId: chat.clientMessageId })
        .onConflictDoNothing()
        .returning();
      if (inserted === undefined) return undefined;
      await tx
        .update(chatPhotos)
        .set({ messageId: chat.id, expiresAt: new Date(nowMs + sentTtlMs) })
        .where(and(inArray(chatPhotos.id, [...photoIds]), isNull(chatPhotos.messageId), eq(chatPhotos.userId, chat.userId)));
      return inserted;
    });
  }

  /**
   * 중고 매물 사진으로 복사할 수 있는 사진: 내 것, 사용자 말에 붙어 있고, 그 말을 보낸 지 maxAgeMs 안이고, 보관 기간 안이고, 아직 복사하지 않은 것.
   * 가장 최근에 보낸 말의 사진이 앞에 오고, 같은 말 안에서는 올린 순서다.
   */
  async eligibleForMarket(userId: string, nowMs: number, maxAgeMs: number): Promise<ChatPhotoRow[]> {
    const rows = await this.db
      .select({ photo: chatPhotos })
      .from(chatPhotos)
      .innerJoin(chatMessages, eq(chatMessages.id, chatPhotos.messageId))
      .where(
        and(
          eq(chatPhotos.userId, userId),
          isNotNull(chatPhotos.messageId),
          isNull(chatPhotos.marketPhotoId),
          gt(chatPhotos.expiresAt, new Date(nowMs)),
          eq(chatMessages.userId, userId),
          eq(chatMessages.role, "user"),
          gte(chatMessages.createdAt, new Date(nowMs - maxAgeMs)),
        ),
      )
      .orderBy(desc(chatMessages.createdAt), asc(chatPhotos.createdAt), asc(chatPhotos.id));
    return rows.map((r) => r.photo);
  }

  /** 복사했다고 표시한다 (아직 표시 없는 사진만: 이미 표시됐으면 false). */
  async markCopied(id: string, marketPhotoId: string): Promise<boolean> {
    const rows = await this.db.update(chatPhotos).set({ marketPhotoId }).where(and(eq(chatPhotos.id, id), isNull(chatPhotos.marketPhotoId))).returning({ id: chatPhotos.id });
    return rows.length > 0;
  }

  async expired(nowMs: number, limit: number): Promise<ChatPhotoRow[]> {
    return this.db.select().from(chatPhotos).where(lte(chatPhotos.expiresAt, new Date(nowMs))).limit(limit);
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(chatPhotos).where(eq(chatPhotos.id, id));
  }

  async ofUser(userId: string): Promise<ChatPhotoRow[]> {
    return this.db.select().from(chatPhotos).where(eq(chatPhotos.userId, userId));
  }

  /** 저장소에서 못 지운 사진: 시간 작업이 곧 다시 지우도록 기간을 지금으로 당긴다. */
  async expireNow(ids: readonly string[], nowMs: number): Promise<void> {
    if (ids.length > 0) await this.db.update(chatPhotos).set({ expiresAt: new Date(nowMs) }).where(inArray(chatPhotos.id, [...ids]));
  }
}
