import { boolean, index, uniqueIndex, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { errands } from "./errands";
import { users } from "./users";

/**
 * 번호 목록 (calls 모듈만 쓴다). 번호 원문은 암호화해 두고(`e164Enc`), 같은 번호 막기는 해시(`e164Hash`), 화면용은 끝 4자리(`last4`)만 평문이다.
 * 이 목록 밖 번호에는 전화를 걸지 않는다 (CLAUDE.md 12).
 */
export const allowedNumbers = pgTable(
  "allowed_numbers",
  {
  id: uuid("id").primaryKey(),
  label: text("label").notNull(),
  e164Enc: text("e164_enc").notNull(),
  e164Hash: text("e164_hash").notNull().unique(),
  last4: text("last4").notNull(),
  /** shop, refund, handoff. */
  purpose: text("purpose").notNull(),
  /** 목 장소 id (검색 결과의 placeRef). 번호가 아니다. */
  placeRef: text("place_ref"),
  addedBy: text("added_by").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // 장소 하나에 번호 하나 (장소 id로 번호를 찾는다)
  (t) => [uniqueIndex("allowed_numbers_place_ref_uniq").on(t.placeRef).where(sql`${t.placeRef} is not null`)],
);

/** 통화 한 건 (calls 모듈만 쓴다). id = callRef. `lastSeq`는 브리지 사건의 멱등 키 (이미 받은 seq는 버린다). */
export const calls = pgTable(
  "calls",
  {
    id: uuid("id").primaryKey(),
    /** 조회와 하루 상한용 (data-model.md에는 없고 이 구현이 더했다, 보고 대상). */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    errandId: uuid("errand_id")
      .notNull()
      .references(() => errands.id, { onDelete: "cascade" }),
    numberId: uuid("number_id").notNull(),
    numberLabel: text("number_label").notNull(),
    toLast4: text("to_last4").notNull(),
    providerCallId: text("provider_call_id"),
    status: text("status").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSec: integer("duration_sec"),
    endReason: text("end_reason"),
    /** 받아 적은 답 `{ answers: { [questionId]: string } }`. */
    summaryJson: jsonb("summary_json"),
  },
  (t) => [index("calls_user_started_idx").on(t.userId, t.startedAt), index("calls_errand_idx").on(t.errandId)],
);

export const callLines = pgTable(
  "call_lines",
  {
    id: uuid("id").primaryKey(),
    /** 브리지 사건의 seq (같은 사건이 다시 처리되어도 줄이 늘지 않게). */
    seq: integer("seq").notNull(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id, { onDelete: "cascade" }),
    /** yongi, other, system. */
    speaker: text("speaker").notNull(),
    text: text("text").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [index("call_lines_call_idx").on(t.callId, t.at), uniqueIndex("call_lines_call_seq_uniq").on(t.callId, t.seq), index("call_lines_at_idx").on(t.at)],
);

/** 운영자 행동 기록 (admin 모듈이 쓴다): 번호 목록 변경 등. */
export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target").notNull(),
  detailJson: jsonb("detail_json"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
