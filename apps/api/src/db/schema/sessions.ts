import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/** auth 모듈만 쓴다. */
export const sessions = pgTable("sessions", {
  /** 토큰의 해시 (원문은 저장하지 않는다). */
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  /** 로그인 요청에 플랫폼이 없어 비어 있을 수 있다 (data-model.md 칸, 보고 대상). */
  platform: text("platform"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
