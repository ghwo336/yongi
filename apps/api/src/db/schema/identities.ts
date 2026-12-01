import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/** identity 모듈만 쓴다. 표시용 캐시: 결과는 체인 attestation이 기준이다. */
export const identities = pgTable("identities", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  provider: text("provider").notNull(),
  attestationUid: text("attestation_uid").notNull(),
  /** 'verified' 하나만 쓴다 (안 됨이면 행을 두지 않는다). */
  status: text("status").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
});
