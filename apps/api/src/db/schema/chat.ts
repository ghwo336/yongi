import { jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/** chat 모듈만 쓴다. 대화 사건 하나 = 행 하나. `token`, `done`은 저장하지 않는다 (shared ChatHistoryItem). */
export const chatMessages = pgTable(
  "chat_messages",
  {
    /** = eventId (UUID v7, 시간순). SSE 프레임의 `id:` 줄, 기록의 eventId, Last-Event-ID와 since가 같은 값을 쓴다. */
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: text("role").notNull(),
    /** `UserMessage` 또는 저장하는 `ChatEvent`. */
    contentJson: jsonb("content_json").notNull(),
    clientMessageId: text("client_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("chat_messages_user_client_uniq").on(t.userId, t.clientMessageId)],
);
