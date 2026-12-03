import { index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * suggestions 모듈만 쓴다. 먼저 제안 (캘린더 일정에서 규칙으로 만든 것). 일정 원문은 저장하지 않는다 (`sourceKey` = 일정 id 해시).
 * `payloadJson` = `{ card: ConfirmCard(variant suggest), errand: { kind, serviceId? } }`: 카드는 그대로 보이고, 수락하면 `errand` 칸의 종류로 심부름이 planning에서 시작한다.
 */
export const suggestions = pgTable(
  "suggestions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    source: text("source").notNull(),
    sourceKey: text("source_key").notNull(),
    kind: text("kind").notNull(),
    payloadJson: jsonb("payload_json").notNull(),
    /** new | accepted | dismissed */
    status: text("status").notNull(),
    /** 수락해서 만든 심부름 (같은 수락을 두 번 눌러도 이 심부름을 돌려준다). */
    errandId: uuid("errand_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("suggestions_user_source_key_uniq").on(t.userId, t.sourceKey), index("suggestions_user_status_idx").on(t.userId, t.status)],
);
