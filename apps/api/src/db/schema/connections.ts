import { index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * connectors 모듈만 쓴다. 사용자 계정 연결 (구글 캘린더). 토큰은 암호화 칸(`tokenEnc`, 키 버전은 암호문 앞 칸)에만 둔다.
 * 사용자와 provider 하나에 연결 하나 (다시 연결하면 그 행을 덮어쓴다).
 */
export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    provider: text("provider").notNull(),
    scopes: jsonb("scopes").notNull(),
    tokenEnc: text("token_enc").notNull(),
    keyVersion: text("key_version").notNull(),
    /** connected | expired */
    status: text("status").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("connections_user_provider_uniq").on(t.userId, t.provider), index("connections_user_idx").on(t.userId)],
);
