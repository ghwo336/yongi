import { boolean, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/** notifications 모듈이 쓴다. */
export const pushTokens = pgTable(
  "push_tokens",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    token: text("token").notNull(),
    platform: text("platform").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.token] })],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind").notNull(),
    /** 같은 사건은 한 번만: 중복 제거 키 (user_id, key 유니크). */
    key: text("key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** 조용한 시간이면 끝나는 시각까지 모아 둔다. */
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    /** 모아 둔 푸시를 나중에 보낼 때 쓰는 글과 딥링크 (data-model.md 표에 없는 칸, 보고 대상). */
    payloadJson: jsonb("payload_json").notNull(),
  },
  (t) => [unique("notifications_user_key_uniq").on(t.userId, t.key)],
);

export const notifySettings = pgTable("notify_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  storeAccepted: boolean("store_accepted").notNull().default(true),
  done: boolean("done").notNull().default(true),
  failed: boolean("failed").notNull().default(true),
  subscriptionReminder: boolean("subscription_reminder").notNull().default(true),
  /** 조용한 시간 (KST 자정부터의 분). 기본 22시~8시. */
  quietStartMin: integer("quiet_start_min").notNull().default(1320),
  quietEndMin: integer("quiet_end_min").notNull().default(480),
});
