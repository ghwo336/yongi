import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { aokrw } from "../types";
import { users } from "./users";

/** errands 모듈이 쓴다. 상태 이동은 `ErrandsService.applyEvent` 하나로만 (structure.md). */
export const errands = pgTable(
  "errands",
  {
    /** = errandRef (UUID v7). 확인 토큰, 서명 요청 멱등 키, 컨트랙트 결제 키를 함께 맡는다. */
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    substep: text("substep"),
    serviceId: text("service_id"),
    parentId: uuid("parent_id"),
    /** aokrw (numeric(78,0) <-> bigint). */
    amount: aokrw("amount"),
    quoteJson: jsonb("quote_json"),
    consentId: uuid("consent_id"),
    signRequestId: text("sign_request_id"),
    /** 이 심부름에 만든 서명 요청 id 모두 (앞선 요청의 뒤늦은 승인도 판정이 키로 알아보게). 현재 것은 `signRequestId`. */
    signRequestIds: jsonb("sign_request_ids").notNull().default([]),
    /** 마지막으로 낸 확인 카드 (같은 토큰으로 다시 누르면 첫 결과를 같은 카드로 돌려주려고). */
    lastCardJson: jsonb("last_card_json"),
    txHash: text("tx_hash"),
    receiptJson: jsonb("receipt_json"),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("errands_user_created_idx").on(t.userId, t.createdAt)],
);

export const errandEvents = pgTable(
  "errand_events",
  {
    id: uuid("id").primaryKey(),
    errandId: uuid("errand_id")
      .notNull()
      .references(() => errands.id),
    type: text("type").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    payloadJson: jsonb("payload_json"),
    source: text("source").notNull(),
    txHash: text("tx_hash"),
    logIndex: integer("log_index"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // 체인 로그 한 줄은 한 번만 적용된다 (둘 다 비어 있는 행은 서로 겹치지 않는다).
  (t) => [unique("errand_events_tx_log_uniq").on(t.txHash, t.logIndex)],
);

/** 다녀온 뒤 얼굴 평가 (`POST /errands/:id/rate`). 심부름 하나에 한 번, 먼저 한 평가가 남는다. errands 모듈이 쓴다. */
export const errandRatings = pgTable("errand_ratings", {
  errandId: uuid("errand_id")
    .primaryKey()
    .references(() => errands.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  /** 1 별로, 2 그저 그래, 3 좋아 */
  face: integer("face").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
