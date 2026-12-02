import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { aokrw } from "../types";

/**
 * market 모듈만 쓴다 (data-model.md). 사용자, 심부름 id는 외래 키로 걸지 않는다: 계정 삭제 때 errands, users와 이 모듈이 각자 자기 행을 지우는데
 * 지우는 순서가 정해져 있지 않아서 외래 키가 서로를 막는다. 이 모듈은 account.deleted로 자기 행을 지운다.
 */
export const marketPhotos = pgTable("market_photos", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull(),
  /** 사진 저장소 오브젝트 키만 (주소는 읽을 때 서명해서 만든다). 위치 정보는 올릴 때 지웠다. */
  objectKey: text("object_key").notNull(),
  w: integer("w").notNull(),
  h: integer("h").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 매물. floor_enc = 최저가 (서버 키로 암호화, 어디에도 내보내지 않는다, 로그 금지). */
export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull(),
    errandId: uuid("errand_id")
      .notNull()
      .unique(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    photoIds: jsonb("photo_ids").notNull().default([]),
    priceShown: aokrw("price_shown").notNull(),
    floorEnc: text("floor_enc").notNull(),
    area: text("area").notNull().default(""),
    /** 만날 수 있는 시각들 (ISO-8601 문자열 배열). */
    slotsJson: jsonb("slots_json").notNull().default([]),
    category: text("category").notNull().default(""),
    /** draft, listed, matched, sold, withdrawn */
    status: text("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("listings_status_idx").on(t.status, t.createdAt)],
);

/** 구하기. ceiling_enc = 최고가 (listings.floor_enc와 같다). */
export const wants = pgTable(
  "wants",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull(),
    errandId: uuid("errand_id")
      .notNull()
      .unique(),
    summary: text("summary").notNull(),
    conditionsJson: jsonb("conditions_json").notNull().default([]),
    ceilingEnc: text("ceiling_enc").notNull(),
    area: text("area").notNull().default(""),
    category: text("category").notNull().default(""),
    /** draft, wanting, matched, bought, withdrawn */
    status: text("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("wants_status_idx").on(t.status, t.createdAt)],
);

const OPEN_DEAL = sql`status not in ('failed', 'released', 'refunded')`;

/**
 * 거래. status: matched(짝이 생기고 이야기 중, 성사 전) 뒤로 DealStatus(proposed ... refunded, failed).
 * 한 매물에 진행 중 거래 하나, 한 구하기에 진행 중 거래 하나 (부분 유니크).
 */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id),
    wantId: uuid("want_id")
      .notNull()
      .references(() => wants.id),
    sellerErrandId: uuid("seller_errand_id")
      .notNull(),
    buyerErrandId: uuid("buyer_errand_id")
      .notNull(),
    status: text("status").notNull(),
    price: aokrw("price"),
    meetAt: timestamp("meet_at", { withTimezone: true }),
    place: text("place"),
    shipBy: timestamp("ship_by", { withTimezone: true }),
    handedAt: timestamp("handed_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    holdEndsAt: timestamp("hold_ends_at", { withTimezone: true }),
    /** 구매자가 "못 받았어"를 판매자 "건넸어"보다 먼저 눌렀다 (건넸어 직후 이의로 이어진다). */
    notReceivedAt: timestamp("not_received_at", { withTimezone: true }),
    /** 판매자 노쇼 (건넬 기한 안에 건넸어가 없었다). */
    noShow: boolean("no_show").notNull().default(false),
    escrowTx: text("escrow_tx"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("deals_listing_open_uniq").on(t.listingId).where(OPEN_DEAL),
    uniqueIndex("deals_want_open_uniq").on(t.wantId).where(OPEN_DEAL),
    index("deals_seller_errand_idx").on(t.sellerErrandId),
    index("deals_buyer_errand_idx").on(t.buyerErrandId),
  ],
);

export const dealDisputes = pgTable("deal_disputes", {
  dealId: uuid("deal_id")
    .primaryKey()
    .references(() => deals.id),
  reason: text("reason").notNull(),
  note: text("note"),
  photoIds: jsonb("photo_ids").notNull().default([]),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  /** 'seller' | 'buyer' */
  resolvedTo: text("resolved_to"),
  resolvedBy: text("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const ratings = pgTable(
  "ratings",
  {
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id),
    fromUserId: uuid("from_user_id")
      .notNull(),
    toUserId: uuid("to_user_id")
      .notNull(),
    stars: integer("stars").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dealId, t.fromUserId] })],
);
