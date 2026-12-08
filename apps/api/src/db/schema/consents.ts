import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { errands } from "./errands";
import { users } from "./users";
import { writes } from "./writes";

/** consent 모듈만 쓴다. 토큰 원문은 저장하지 않는다 (해시만). */
export const consents = pgTable("consents", {
  id: uuid("id").primaryKey(),
  /** 토큰을 발급받은 사용자. consume이 요청 세션의 사용자와 맞춰 본다. */
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  /** 심부름을 가리키는 외래 키는 ON DELETE CASCADE (data-model.md). */
  errandId: uuid("errand_id").references(() => errands.id, { onDelete: "cascade" }),
  /**
   * 쓰기 확인(action `write`)의 대상 (Y-34: 대상 id + action). 심부름 토큰은 `errand_id`, 쓰기 토큰은 `write_id`, 둘 중 정확히 하나만 있다.
   * 돈 길(결제, 전화, 취소, 한도, 용이끼리)의 칸과 외래 키는 그대로 두었다. 쓰기 행이 지워지면 토큰도 지워진다 (ON DELETE CASCADE).
   */
  writeId: uuid("write_id").references(() => writes.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  payloadHash: text("payload_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
}, (t) => [
  // 대상은 하나뿐이고, `write`만 쓰기 대상이다: 한쪽 토큰이 다른 쪽 대상에 붙을 수 없다 (DB도 막는다)
  check("consents_one_target", sql`(${t.errandId} IS NOT NULL) <> (${t.writeId} IS NOT NULL)`),
  check("consents_write_action", sql`(${t.action} = 'write') = (${t.writeId} IS NOT NULL)`),
]);
