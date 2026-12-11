import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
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
    /** 거래가 접힌(failed) 이유 (DR-93: 용이끼리 꼬리표 "안 맞았어요"와 "이야기가 끝났어요"를 가른다): price, time, expired, declined. 접히지 않았거나 옛 행은 null. */
    failReason: text("fail_reason"),
    /** 판매자 용이가 판매자에게 물어 아직 답을 못 받은 질문 (한 거래에 하나, peer_ask_owner). 답이 이야기로 가면(`POST /chat/messages`의 `replyTo`) 비운다. 구매자 글에서 나온 글이라 모델에는 항상 wrapData로만 간다. */
    ownerQuestion: text("owner_question"),
    ownerQuestionAt: timestamp("owner_question_at", { withTimezone: true }),
    /** 이 물음을 닫은 답의 clientMessageId (DR-102): 같은 키로 다시 온 답은 이미 전해진 것으로 보고 다시 전하지 않는다 (닫은 뒤 내 말을 저장하기 전에 죽어도 같은 키의 재시도가 성공한다). 새 물음이 열리면 비운다. */
    ownerAnswerKey: text("owner_answer_key"),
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
    /** 에스크로 열기를 보냈는데 결과를 알 수 없었던 때. 있으면 다시 보내지 않고 체인만 읽는다 (사람이 확인한 뒤 forceOpen). */
    openUnknownAt: timestamp("open_unknown_at", { withTimezone: true }),
    /** 접힌 거래에 늦은 결제가 들어온 것을 찾은 때. 있으면 열지 않은 돈을 돌려줄 때까지(결제 refunded) 계속 살핀다. */
    latePaymentAt: timestamp("late_payment_at", { withTimezone: true }),
    /** 우리가 노쇼 환불(refundUnshipped)을 보내려 한 때. 체인 환불이 이 표시 없이 왔으면(합의 환불 settleByBoth 등) 노쇼가 아니다. */
    shipRefundAttemptedAt: timestamp("ship_refund_attempted_at", { withTimezone: true }),
    /** 판매자가 "못 만났어"에서 "다시 잡기"를 누른 때 (Y-40). 있으면 새 날이 잡힐 때까지(최대 48시간) 거래는 funded로 남고 돈은 에스크로에 그대로 있다. 새 날이 잡히거나 접히면 비운다. */
    notMetAt: timestamp("not_met_at", { withTimezone: true }),
    /** 새 날을 다시 잡은 횟수 (체인 reschedule 횟수와 같다. 한도는 에스크로 MAX_RESCHEDULES). 약속 알림 작업이 옛 약속의 것인지 가르는 값이기도 하다. */
    rescheduleCount: integer("reschedule_count").notNull().default(0),
    /** 판매자가 "거래 접기"(cancelBySeller)를 보내려 한 때 (또는 48시간이 지나 우리가 접으려 한 때). 체인 환불이 이 표시와 함께 왔을 때만 판매자가 접은 환불로 본다. */
    sellerCancelAt: timestamp("seller_cancel_at", { withTimezone: true }),
    /**
     * 지금 도는 흥정 차례의 쪽 (seller, buyer, Y-41). 차례를 시작할 때 비어 있거나 오래된 것만 바꿔 잡는다 (비교 후 바꾸기): 한 거래에 한 번에 한 차례만 돈다.
     * 차례가 끝나면 비운다. 서버가 차례 도중 죽어 남은 값은 `turnStartedAt`이 오래되면 다시 잡을 수 있다.
     */
    turnOwner: text("turn_owner"),
    turnStartedAt: timestamp("turn_started_at", { withTimezone: true }),
    /** 흥정 차례에서 모델을 부르지 못한 횟수 (429, 장애). 상한을 넘으면 가격이 아닌 이유(기한)로 접는다. 그 전에는 정리 작업이 다시 시도한다. */
    haggleErrors: integer("haggle_errors").notNull().default(0),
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

/**
 * 용이끼리 흥정의 값 (Y-41). 제시(offer), 받아들임(accept), 그만둠(walk) 한 번이 한 행이다. 값은 성사 전 흥정의 기록이고 한계 가격은 여기에 없다.
 * - `turnKey`: 그 차례가 답한 상대 줄 id에 쪽을 붙인 값. 같은 차례가 두 번 돌아도(사건 재전달, 경합) 값은 한 번만 적힌다.
 * - 받아들임과 그만둠은 거래에 하나뿐이다 (부분 유니크): 두 쪽이 동시에 받아들여도 한 쪽만 이긴다.
 * - 가장 나중 행은 id(uuidv7, 시간순)로 고른다.
 */
export const dealOffers = pgTable(
  "deal_offers",
  {
    id: uuid("id").primaryKey(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id),
    /** seller, buyer */
    side: text("side").notNull(),
    /** offer, accept, walk */
    kind: text("kind").notNull(),
    /** 제시가 또는 받아들인 값 (aokrw). 그만둠은 null. */
    price: aokrw("price"),
    turnKey: text("turn_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("deal_offers_turn_uniq").on(t.dealId, t.turnKey),
    uniqueIndex("deal_offers_end_uniq").on(t.dealId).where(sql`kind <> 'offer'`),
    check("deal_offers_side_chk", sql`${t.side} in ('seller', 'buyer')`),
    check("deal_offers_kind_chk", sql`${t.kind} in ('offer', 'accept', 'walk')`),
    // 제시와 받아들임에는 값이 있어야 한다 (그만둠만 값이 없다)
    check("deal_offers_price_chk", sql`${t.kind} = 'walk' or (${t.price} is not null and ${t.price} > 0)`),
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
