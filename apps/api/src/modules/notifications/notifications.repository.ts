import { Inject, Injectable } from "@nestjs/common";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { notifications, notifySettings, pushTokens } from "../../db/schema";

export type SettingsRow = typeof notifySettings.$inferSelect;
export type NotificationRow = typeof notifications.$inferSelect;

@Injectable()
export class NotificationsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async upsertToken(userId: string, token: string, platform: string): Promise<void> {
    await this.db
      .insert(pushTokens)
      .values({ userId, token, platform })
      .onConflictDoUpdate({ target: [pushTokens.userId, pushTokens.token], set: { platform, updatedAt: new Date() } });
  }

  async tokensOf(userId: string): Promise<string[]> {
    const rows = await this.db.select({ token: pushTokens.token }).from(pushTokens).where(eq(pushTokens.userId, userId));
    return rows.map((r) => r.token);
  }

  async findSettings(userId: string): Promise<SettingsRow | undefined> {
    const [row] = await this.db.select().from(notifySettings).where(eq(notifySettings.userId, userId));
    return row;
  }

  async upsertSettings(userId: string, patch: Partial<Omit<SettingsRow, "userId">>): Promise<SettingsRow> {
    const [row] = await this.db
      .insert(notifySettings)
      .values({ userId, ...patch })
      .onConflictDoUpdate({ target: notifySettings.userId, set: patch })
      .returning();
    if (row === undefined) throw new Error("알림 설정 저장 실패");
    return row;
  }

  /** 키를 먼저 잡는다. 이미 있으면 false (중복). */
  async claim(row: typeof notifications.$inferInsert): Promise<boolean> {
    const inserted = await this.db.insert(notifications).values(row).onConflictDoNothing().returning({ id: notifications.id });
    return inserted.length > 0;
  }

  async markSent(id: string, at: Date): Promise<void> {
    await this.db.update(notifications).set({ sentAt: at }).where(eq(notifications.id, id));
  }

  /** 아직 안 보낸 것 중 보낼 때가 된 것 (모아 둔 것과 보내기 실패로 남은 것). */
  async dueUnsent(now: Date, limit: number): Promise<NotificationRow[]> {
    return this.db
      .select()
      .from(notifications)
      .where(and(isNull(notifications.sentAt), or(isNull(notifications.scheduledFor), lte(notifications.scheduledFor, now))))
      .limit(limit);
  }

  async removeUser(userId: string): Promise<void> {
    await this.db.delete(pushTokens).where(eq(pushTokens.userId, userId));
    await this.db.delete(notifications).where(eq(notifications.userId, userId));
    await this.db.delete(notifySettings).where(eq(notifySettings.userId, userId));
  }
}
