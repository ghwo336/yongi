import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { errands } from "./errands";
import { users } from "./users";

/** consent 모듈만 쓴다. 토큰 원문은 저장하지 않는다 (해시만). */
export const consents = pgTable("consents", {
  id: uuid("id").primaryKey(),
  /** 토큰을 발급받은 사용자. consume이 요청 세션의 사용자와 맞춰 본다. */
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  /** 심부름을 가리키는 외래 키는 ON DELETE CASCADE (data-model.md). */
  errandId: uuid("errand_id")
    .notNull()
    .references(() => errands.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  payloadHash: text("payload_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});
