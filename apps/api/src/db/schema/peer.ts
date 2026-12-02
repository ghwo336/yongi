import { boolean, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/** peer 모듈만 쓴다 (data-model.md). 용이끼리 이야기 하나 (Y-18). 중고는 ref_id = deal id. */
export const peerThreads = pgTable(
  "peer_threads",
  {
    id: uuid("id").primaryKey(),
    template: text("template").notNull(),
    refId: text("ref_id").notNull(),
    /** 참여 심부름들 (uuid 문자열 배열). */
    errandIds: jsonb("errand_ids").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("peer_threads_template_ref_uniq").on(t.template, t.refId)],
);

/** 걸러진 말만. 걸러진 원문은 저장하지 않는다. */
export const peerLines = pgTable("peer_lines", {
  id: uuid("id").primaryKey(),
  threadId: uuid("thread_id")
    .notNull()
    .references(() => peerThreads.id),
  fromErrandId: uuid("from_errand_id"),
  role: text("role").notNull(),
  text: text("text").notNull(),
  /** 걸러져 가려진 줄이면 true (원문은 없다). */
  filtered: boolean("filtered").notNull().default(false),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/** 용이끼리 막기. 모든 템플릿 공통 (Y-18). */
export const peerBlocks = pgTable(
  "peer_blocks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    blockedUserId: uuid("blocked_user_id")
      .notNull()
      .references(() => users.id),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.blockedUserId] })],
);
