import { boolean, index, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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
  /**
   * 줄의 덧붙임 (DR-109, DR-111, 2026-12-11b): `{ offer?: aokrw 10진 문자열, mark?: "accept" | "walk" | "expired" | "ended" }`.
   * offer는 흥정 제시가(말 글에는 값이 없다), mark는 시스템 줄 모양 (받아들임 check good, 기한 지남 clock, 끝 줄). 옛 줄은 null.
   */
  meta: jsonb("meta"),
});

/**
 * 상대를 가리키는 불투명한 값 (Y-25). 앱은 다른 사용자의 user id를 받지 않고 이 값으로 막고 푼다.
 * ref는 서버 HMAC(보는 사람, 상대, 거래)이라 거래마다 다르고, 보는 사람 밖에서는 아무 뜻이 없다.
 */
export const peerRefs = pgTable(
  "peer_refs",
  {
    ref: text("ref").primaryKey(),
    viewerUserId: uuid("viewer_user_id")
      .notNull()
      .references(() => users.id),
    peerUserId: uuid("peer_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("peer_refs_viewer_idx").on(t.viewerUserId)],
);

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
