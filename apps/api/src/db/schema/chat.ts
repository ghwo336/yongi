import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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

/**
 * 대화 사진 (Y-35, product/photos.md). chat 모듈만 쓴다. 사용자, 메시지 id는 외래 키로 걸지 않는다 (market_photos와 같은 이유: 계정 삭제 때 각 모듈이 자기 행을 지운다).
 * 서버 사본 하나만 둔다 (긴 변 1600, 메타데이터 없음). 원본은 두지 않는다.
 */
export const chatPhotos = pgTable(
  "chat_photos",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    /** 사진 저장소 오브젝트 키만: `chat/{userId}/{id}.jpg` (주소는 읽을 때 서명해서 만든다). */
    objectKey: text("object_key").notNull(),
    w: integer("w").notNull(),
    h: integer("h").notNull(),
    /** 이 사진을 보낸 사용자 말 (chat_messages.id). null = 올리기만 하고 아직 안 보낸 것. */
    messageId: uuid("message_id"),
    /** 이 사진을 중고 매물 사진으로 복사했으면 그 사본(market_photos.id). 같은 사진을 두 번 복사하지 않는 표시다 (외래 키 없음: 사본은 중고 규칙으로 따로 산다, 이 사진이 지워져도 사본은 남는다). */
    marketPhotoId: uuid("market_photo_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** 이 시각이 지나면 지운다: 안 보낸 것은 올린 뒤 24시간, 보낸 것은 보낸 뒤 30일 (chat.photoCleanup). */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("chat_photos_user_created_idx").on(t.userId, t.createdAt), index("chat_photos_expires_idx").on(t.expiresAt), index("chat_photos_message_idx").on(t.messageId)],
);
