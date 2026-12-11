import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, lt, notInArray, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { dealDisputes, dealOffers, deals, listings, marketPhotos, ratings, wants } from "../../db/schema";

export type PhotoRow = typeof marketPhotos.$inferSelect;
export type ListingRow = typeof listings.$inferSelect;
export type WantRow = typeof wants.$inferSelect;
export type DealRow = typeof deals.$inferSelect;
export type DisputeRow = typeof dealDisputes.$inferSelect;
export type OfferRow = typeof dealOffers.$inferSelect;

/** 쿼리만 (structure.md). 업무 규칙과 한계 가격 복호화는 service 몫. */
@Injectable()
export class MarketRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  // ---- 사진
  async insertPhoto(row: typeof marketPhotos.$inferInsert): Promise<void> {
    await this.db.insert(marketPhotos).values(row);
  }

  async photosByIds(ids: readonly string[]): Promise<PhotoRow[]> {
    if (ids.length === 0) return [];
    return await this.db.select().from(marketPhotos).where(inArray(marketPhotos.id, [...ids]));
  }

  async photosOfUser(userId: string): Promise<PhotoRow[]> {
    return await this.db.select().from(marketPhotos).where(eq(marketPhotos.userId, userId));
  }

  async deletePhotosOfUser(userId: string): Promise<void> {
    await this.db.delete(marketPhotos).where(eq(marketPhotos.userId, userId));
  }

  // ---- 매물
  async insertListing(row: typeof listings.$inferInsert): Promise<ListingRow> {
    const [saved] = await this.db.insert(listings).values(row).returning();
    if (saved === undefined) throw new Error("매물을 저장하지 못했다");
    return saved;
  }

  async listing(id: string): Promise<ListingRow | undefined> {
    const [row] = await this.db.select().from(listings).where(eq(listings.id, id));
    return row;
  }

  async listingsByIds(ids: readonly string[]): Promise<ListingRow[]> {
    if (ids.length === 0) return [];
    return await this.db.select().from(listings).where(inArray(listings.id, [...ids]));
  }

  async listingByErrand(errandId: string): Promise<ListingRow | undefined> {
    const [row] = await this.db.select().from(listings).where(eq(listings.errandId, errandId));
    return row;
  }

  /** `expectStatus`가 있으면 그 상태일 때만 쓴다 (읽고 쓰는 사이에 상태가 바뀐 경쟁에서 열린 매물을 덮어쓰지 않는다). 0행이면 undefined. */
  async updateListing(id: string, patch: Partial<typeof listings.$inferInsert>, expectStatus?: string): Promise<ListingRow | undefined> {
    const [row] = await this.db.update(listings).set(patch).where(expectStatus === undefined ? eq(listings.id, id) : and(eq(listings.id, id), eq(listings.status, expectStatus))).returning();
    return row;
  }

  /** 상태가 `from` 중 하나일 때만 바꾼다 (경쟁에서 한 번만 이긴다). */
  async setListingStatus(id: string, from: readonly string[], to: string): Promise<boolean> {
    const rows = await this.db.update(listings).set({ status: to }).where(and(eq(listings.id, id), inArray(listings.status, [...from]))).returning({ id: listings.id });
    return rows.length > 0;
  }

  async listedListings(): Promise<ListingRow[]> {
    return await this.db.select().from(listings).where(eq(listings.status, "listed")).orderBy(asc(listings.createdAt), asc(listings.id));
  }

  /**
   * 주어진 사용자들 밖의 가장 최근 매물이나 구하기의 동네 (없으면 undefined). 개발 데모 구동기가 "진짜 사용자 근처"를 알아내는 읽기 전용 질의다.
   */
  async latestAreaOutside(excludeUserIds: readonly string[]): Promise<string | undefined> {
    const [l] = await this.db.select({ area: listings.area, at: listings.createdAt }).from(listings).where(notInArray(listings.userId, [...excludeUserIds])).orderBy(desc(listings.createdAt)).limit(1);
    const [w] = await this.db.select({ area: wants.area, at: wants.createdAt }).from(wants).where(notInArray(wants.userId, [...excludeUserIds])).orderBy(desc(wants.createdAt)).limit(1);
    if (l === undefined) return w?.area;
    if (w === undefined) return l.area;
    return l.at.getTime() >= w.at.getTime() ? l.area : w.area;
  }

  async listingsOfUser(userId: string): Promise<ListingRow[]> {
    return await this.db.select().from(listings).where(eq(listings.userId, userId)).orderBy(desc(listings.createdAt));
  }

  /** 거래 기록이 걸린 매물은 지우지 않고 내용만 비운다 (상대 거래 기록이 가리키는 행이다). */
  async deleteListingsOfUser(userId: string): Promise<void> {
    await this.db.execute(sql`delete from listings l where l.user_id = ${userId} and not exists (select 1 from deals d where d.listing_id = l.id)`);
    await this.db.update(listings).set({ title: "삭제됨", body: "", photoIds: [], floorEnc: "", area: "", slotsJson: [], status: "withdrawn" }).where(eq(listings.userId, userId));
  }

  // ---- 구하기
  async insertWant(row: typeof wants.$inferInsert): Promise<WantRow> {
    const [saved] = await this.db.insert(wants).values(row).returning();
    if (saved === undefined) throw new Error("구하기를 저장하지 못했다");
    return saved;
  }

  async want(id: string): Promise<WantRow | undefined> {
    const [row] = await this.db.select().from(wants).where(eq(wants.id, id));
    return row;
  }

  async wantByErrand(errandId: string): Promise<WantRow | undefined> {
    const [row] = await this.db.select().from(wants).where(eq(wants.errandId, errandId));
    return row;
  }

  async updateWant(id: string, patch: Partial<typeof wants.$inferInsert>): Promise<WantRow | undefined> {
    const [row] = await this.db.update(wants).set(patch).where(eq(wants.id, id)).returning();
    return row;
  }

  async setWantStatus(id: string, from: readonly string[], to: string): Promise<boolean> {
    const rows = await this.db.update(wants).set({ status: to }).where(and(eq(wants.id, id), inArray(wants.status, [...from]))).returning({ id: wants.id });
    return rows.length > 0;
  }

  async wantingWants(): Promise<WantRow[]> {
    return await this.db.select().from(wants).where(eq(wants.status, "wanting")).orderBy(asc(wants.createdAt), asc(wants.id));
  }

  async wantsOfUser(userId: string): Promise<WantRow[]> {
    return await this.db.select().from(wants).where(eq(wants.userId, userId)).orderBy(desc(wants.createdAt));
  }

  async deleteWantsOfUser(userId: string): Promise<void> {
    await this.db.execute(sql`delete from wants w where w.user_id = ${userId} and not exists (select 1 from deals d where d.want_id = w.id)`);
    await this.db.update(wants).set({ summary: "삭제됨", conditionsJson: [], ceilingEnc: "", area: "", status: "withdrawn" }).where(eq(wants.userId, userId));
  }

  // ---- 거래
  /** 진행 중 거래가 이미 있으면(부분 유니크) 넣지 않고 false. */
  async insertDeal(row: typeof deals.$inferInsert): Promise<boolean> {
    const rows = await this.db.insert(deals).values(row).onConflictDoNothing().returning({ id: deals.id });
    return rows.length > 0;
  }

  // ---- 흥정 (Y-41)
  /** 흥정 한 번을 적는다. 같은 차례(turnKey)가 이미 적혔거나, 받아들임과 그만둠이 이미 있으면 적지 않고 false. */
  async insertOffer(row: typeof dealOffers.$inferInsert): Promise<boolean> {
    const rows = await this.db.insert(dealOffers).values(row).onConflictDoNothing().returning({ id: dealOffers.id });
    return rows.length > 0;
  }

  /** 이 쪽의 가장 나중 제시 (받아들임, 그만둠은 빼고). */
  async latestOffer(dealId: string, side: string): Promise<OfferRow | undefined> {
    const [row] = await this.db.select().from(dealOffers).where(and(eq(dealOffers.dealId, dealId), eq(dealOffers.side, side), eq(dealOffers.kind, "offer"))).orderBy(desc(dealOffers.id)).limit(1);
    return row;
  }

  /** 거래의 흥정 기록 (오래된 것부터). */
  async offersOf(dealId: string): Promise<OfferRow[]> {
    return await this.db.select().from(dealOffers).where(eq(dealOffers.dealId, dealId)).orderBy(asc(dealOffers.id));
  }

  /** 받아들임 또는 그만둠 줄 (거래에 하나뿐, 부분 유니크). 정리 작업이 적힌 뒤 멈춘 거래를 마저 잇는다. */
  async endOffer(dealId: string): Promise<OfferRow | undefined> {
    const [row] = await this.db.select().from(dealOffers).where(and(eq(dealOffers.dealId, dealId), sql`${dealOffers.kind} <> 'offer'`)).limit(1);
    return row;
  }

  /** 아직 흥정 중(matched)인 거래 (흥정 정리 작업). */
  async matchedDeals(): Promise<DealRow[]> {
    return await this.db.select().from(deals).where(eq(deals.status, "matched")).orderBy(asc(deals.createdAt));
  }

  /**
   * 흥정 차례를 잡는다 (비교 후 바꾸기): 이야기 중(matched)이고 돌고 있는 차례가 없을 때만 (`staleBefore`보다 먼저 잡힌 차례는 죽은 것으로 본다).
   * 한 거래에 한 번에 한 차례만 돈다. 잡았으면 true. `token`은 놓을 때 이 차례인지 가른다.
   */
  async claimHaggleTurn(dealId: string, token: string, at: Date, staleBefore: Date): Promise<boolean> {
    const rows = await this.db
      .update(deals)
      .set({ turnOwner: token, turnStartedAt: at })
      .where(and(eq(deals.id, dealId), eq(deals.status, "matched"), or(sql`${deals.turnOwner} is null`, lt(deals.turnStartedAt, staleBefore))))
      .returning({ id: deals.id });
    return rows.length > 0;
  }

  /** 잡은 차례를 놓는다 (이 차례일 때만: 죽은 것으로 보고 다른 차례가 가져갔으면 그대로 둔다). `ok`면 모델 오류 횟수를 0으로 되돌린다. 시작 시각은 남긴다 (정리 작업이 멈춤을 잰다). */
  async releaseHaggleTurn(dealId: string, token: string, ok: boolean): Promise<void> {
    await this.db
      .update(deals)
      .set(ok ? { turnOwner: null, haggleErrors: 0 } : { turnOwner: null })
      .where(and(eq(deals.id, dealId), eq(deals.turnOwner, token)));
  }

  /** 모델 오류로 끝난 차례: 차례를 놓고 오류 횟수를 하나 올린다 (이 차례일 때만). 올린 뒤 횟수, 이 차례가 아니었으면 undefined. */
  async failHaggleTurn(dealId: string, token: string): Promise<number | undefined> {
    const [row] = await this.db
      .update(deals)
      .set({ turnOwner: null, haggleErrors: sql`${deals.haggleErrors} + 1` })
      .where(and(eq(deals.id, dealId), eq(deals.turnOwner, token)))
      .returning({ errors: deals.haggleErrors });
    return row?.errors;
  }

  /** 이 거래가 아직 용이끼리 이야기 중(matched)인가를 줄 적기와 같은 문장 안에서 보는 조건 (peer.say의 onlyIf). 행을 for share로 잠가 상태 바꾸기와 경합하지 않는다. */
  talkOpenSql(dealId: string): SQL {
    return sql`exists (select 1 from deals where id = ${dealId}::uuid and status = 'matched' for share)`;
  }

  async deal(id: string): Promise<DealRow | undefined> {
    const [row] = await this.db.select().from(deals).where(eq(deals.id, id));
    return row;
  }

  async dealBySellerErrand(errandId: string): Promise<DealRow | undefined> {
    const [row] = await this.db.select().from(deals).where(eq(deals.sellerErrandId, errandId)).orderBy(desc(deals.createdAt)).limit(1);
    return row;
  }

  async dealByBuyerErrand(errandId: string): Promise<DealRow | undefined> {
    const [row] = await this.db.select().from(deals).where(eq(deals.buyerErrandId, errandId)).orderBy(desc(deals.createdAt)).limit(1);
    return row;
  }

  /**
   * 판매자 용이의 물음을 열어 둔다: 이 거래에 열린 물음이 없을 때만 (한 거래에 하나, `expiredBefore`보다 오래된 물음은 닫힌 것으로 본다), 아직 이야기 중(matched)일 때만 (같은 문장에서 본다).
   * 이긴 한 번만 true.
   */
  async claimOwnerQuestion(id: string, question: string, at: Date, expiredBefore: Date): Promise<boolean> {
    const rows = await this.db
      .update(deals)
      .set({ ownerQuestion: question, ownerQuestionAt: at, ownerAnswerKey: null, updatedAt: new Date() })
      .where(and(eq(deals.id, id), or(sql`${deals.ownerQuestion} is null`, lt(deals.ownerQuestionAt, expiredBefore)), eq(deals.status, "matched")))
      .returning({ id: deals.id });
    return rows.length > 0;
  }

  /** 물음을 닫는다: 그 물음(열린 때 `at`)일 때만. 그 사이 새 물음이 열렸으면 닫지 않는다 (false). 같은 답이 두 번 가지 않는다. */
  async clearOwnerQuestion(id: string, at: Date, answerKey: string | null = null): Promise<boolean> {
    const rows = await this.db
      .update(deals)
      .set({ ownerQuestion: null, ownerQuestionAt: null, ownerAnswerKey: answerKey, updatedAt: new Date() })
      .where(and(eq(deals.id, id), eq(deals.ownerQuestionAt, at)))
      .returning({ id: deals.id });
    return rows.length > 0;
  }

  async dealsOfErrands(errandIds: readonly string[]): Promise<DealRow[]> {
    if (errandIds.length === 0) return [];
    return await this.db.select().from(deals).where(or(inArray(deals.sellerErrandId, [...errandIds]), inArray(deals.buyerErrandId, [...errandIds])));
  }

  /** 에스크로와 맞춰야 하는 진행 중 거래 (열기 전 seller_agreed부터 이의까지). */
  async openDeals(): Promise<DealRow[]> {
    return await this.db.select().from(deals).where(inArray(deals.status, ["seller_agreed", "funded", "handed", "received", "disputed"]));
  }

  /** 늦은 결제를 찾아 둔 접힌 거래 (돌려받을 때까지 계속 살핀다). */
  async latePaymentDeals(): Promise<DealRow[]> {
    return await this.db.select().from(deals).where(and(eq(deals.status, "failed"), sql`${deals.latePaymentAt} is not null`));
  }

  /** 열기 결과를 몰라 접은 거래 (열기가 나중에 체인에 닿았는지 계속 본다). */
  async failedOpenUnknownDeals(): Promise<DealRow[]> {
    return await this.db.select().from(deals).where(and(eq(deals.status, "failed"), sql`${deals.openUnknownAt} is not null`));
  }

  /** 접힌 거래 중 성사 조건(가격)까지 갔던 것 (늦은 결제를 찾는다). */
  async failedDealsSince(since: Date): Promise<DealRow[]> {
    return await this.db.select().from(deals).where(and(eq(deals.status, "failed"), sql`${deals.price} is not null`, sql`${deals.updatedAt} >= ${since}`));
  }

  /** 상태가 `from` 중 하나일 때만 `patch`로 바꾼다. 한 번만 이긴다 (두 번 눌러도, 작업이 두 번 돌아도). */
  async transition(id: string, from: readonly string[], patch: Partial<typeof deals.$inferInsert>): Promise<DealRow | undefined> {
    const [row] = await this.db
      .update(deals)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(deals.id, id), inArray(deals.status, [...from])))
      .returning();
    return row;
  }

  /**
   * "다시 잡기"를 눌렀는데 새 날이 아직 없다 (Y-40): funded이고 아직 안 눌렀을 때만 한 번 표시한다. 이미 눌렸으면 undefined (같은 누름이 두 번 와도 한 번).
   */
  async markNotMet(id: string, at: Date): Promise<DealRow | undefined> {
    const [row] = await this.db
      .update(deals)
      .set({ notMetAt: at, notReceivedAt: null, updatedAt: new Date() }) // 판매자가 못 만났다고 하면 구매자의 앞선 "못 받았어" 표시는 새 날에 이어지지 않는다 (건넸어가 자동 이의로 이어지지 않게)
      .where(and(eq(deals.id, id), eq(deals.status, "funded"), sql`${deals.notMetAt} is null`))
      .returning();
    return row;
  }

  /**
   * 새 날을 기록한다 (Y-40): funded일 때만. 약속과 건넬 기한을 바꾸고 못 만남 표시를 비우고 횟수를 하나 올린다. 읽은 횟수(`expectCount`)가 그대로일 때만 되므로 같은 일이 두 번 와도 한 번만 반영된다.
   */
  async applyReschedule(id: string, expectCount: number, patch: { meetAt: Date; shipBy: Date }): Promise<DealRow | undefined> {
    const [row] = await this.db
      .update(deals)
      .set({ meetAt: patch.meetAt, shipBy: patch.shipBy, notMetAt: null, notReceivedAt: null, rescheduleCount: expectCount + 1, updatedAt: new Date() })
      .where(and(eq(deals.id, id), eq(deals.status, "funded"), eq(deals.rescheduleCount, expectCount)))
      .returning();
    return row;
  }

  /** 접기를 보냈다는 표시를 지운다. 거래가 아직 funded일 때만 (그 사이 다른 길로 환불됐으면 표시를 남겨 접은 환불로 맞춘다). */
  async clearSellerCancelIfFunded(id: string): Promise<void> {
    await this.db.update(deals).set({ sellerCancelAt: null, updatedAt: new Date() }).where(and(eq(deals.id, id), eq(deals.status, "funded")));
  }

  async setDeal(id: string, patch: Partial<typeof deals.$inferInsert>): Promise<void> {
    await this.db.update(deals).set({ ...patch, updatedAt: new Date() }).where(eq(deals.id, id));
  }

  /** 이 사용자가 판매자이거나 구매자인 거래 중 진행 중인 것이 있는가 (account가 삭제를 막는다). */
  async hasOpenDeal(userId: string): Promise<boolean> {
    const rows = await this.db.execute(sql`
      select 1 from deals d
      join errands se on se.id = d.seller_errand_id
      join errands be on be.id = d.buyer_errand_id
      where (se.user_id = ${userId} or be.user_id = ${userId})
        and d.status not in ('failed', 'released', 'refunded')
      limit 1`);
    return rows.rows.length > 0;
  }

  /** 이 짝(매물, 구하기)으로 거래를 시도한 적이 있는가 (접힌 것 포함). 접힌 짝은 다시 맞추지 않는다 (market.md "성사 실패면 다음"). */
  async pairExists(listingId: string, wantId: string): Promise<boolean> {
    const rows = await this.db.select({ id: deals.id }).from(deals).where(and(eq(deals.listingId, listingId), eq(deals.wantId, wantId))).limit(1);
    return rows.length > 0;
  }

  async countDealsOfListingSince(listingId: string, since: Date): Promise<number> {
    const r = await this.db.execute(sql`select count(*)::int as n from deals where listing_id = ${listingId} and created_at >= ${since}`);
    return (r.rows[0] as { n: number }).n;
  }

  async countListingsSince(userId: string, since: Date): Promise<number> {
    const r = await this.db.execute(sql`select count(*)::int as n from listings where user_id = ${userId} and created_at >= ${since}`);
    return (r.rows[0] as { n: number }).n;
  }

  async countWantsSince(userId: string, since: Date): Promise<number> {
    const r = await this.db.execute(sql`select count(*)::int as n from wants where user_id = ${userId} and created_at >= ${since}`);
    return (r.rows[0] as { n: number }).n;
  }

  async countPhotosSince(userId: string, since: Date): Promise<number> {
    const r = await this.db.execute(sql`select count(*)::int as n from market_photos where user_id = ${userId} and created_at >= ${since}`);
    return (r.rows[0] as { n: number }).n;
  }

  /** 올린 지 오래됐는데 어떤 매물, 이의에도 붙지 않은 사진 (고아). */
  async orphanPhotos(before: Date): Promise<PhotoRow[]> {
    const r = await this.db.execute(sql`
      select p.* from market_photos p
      where p.created_at < ${before}
        and not exists (select 1 from listings l where l.photo_ids @> to_jsonb(p.id::text))
        and not exists (select 1 from deal_disputes d where d.photo_ids @> to_jsonb(p.id::text))`);
    return (r.rows as Array<Record<string, unknown>>).map((x) => ({ id: x["id"] as string, userId: x["user_id"] as string, objectKey: x["object_key"] as string, w: x["w"] as number, h: x["h"] as number, createdAt: x["created_at"] as Date }));
  }

  async deletePhoto(id: string): Promise<void> {
    await this.db.delete(marketPhotos).where(eq(marketPhotos.id, id));
  }

  // ---- 분쟁, 평점, 평판
  async insertDispute(row: typeof dealDisputes.$inferInsert): Promise<void> {
    await this.db.insert(dealDisputes).values(row).onConflictDoNothing();
  }

  async dispute(dealId: string): Promise<DisputeRow | undefined> {
    const [row] = await this.db.select().from(dealDisputes).where(eq(dealDisputes.dealId, dealId));
    return row;
  }

  /** 이 호출이 남긴 판정 기록만 지운다 (resolvedAt이 같을 때만: 다른 호출이 남긴 기록을 지우지 않는다). */
  async clearResolution(dealId: string, at: Date): Promise<void> {
    await this.db.update(dealDisputes).set({ resolvedTo: null, resolvedBy: null, resolvedAt: null }).where(and(eq(dealDisputes.dealId, dealId), eq(dealDisputes.resolvedAt, at)));
  }

  /** 같은 구하기로 만든 다른 거래 중 아직 진행 중인 것 (맞춤, 제안, 판매자 동의: 아직 결제 전). */
  async openDealsOfWant(wantId: string, exceptDealId: string): Promise<DealRow[]> {
    return await this.db.select().from(deals).where(and(eq(deals.wantId, wantId), inArray(deals.status, ["matched", "proposed", "seller_agreed"]), sql`${deals.id} <> ${exceptDealId}`));
  }

  /**
   * 판정 방향을 한 번에 조건부로 남긴다: 기록이 없을 때만 새로 쓰고(created), 같은 방향 기록이 있으면 그대로 두고 통과한다(created 아님).
   * 반대 방향 기록이 있거나 이의 행이 없으면 undefined (동시에 반대로 판정해도 하나만 통과한다).
   */
  async resolveDispute(dealId: string, to: "seller" | "buyer", by: string): Promise<{ created: boolean; at: Date | null } | undefined> {
    const at = new Date();
    const rows = await this.db
      .update(dealDisputes)
      .set({ resolvedTo: to, resolvedBy: by, resolvedAt: at })
      .where(and(eq(dealDisputes.dealId, dealId), sql`${dealDisputes.resolvedTo} is null`))
      .returning({ d: dealDisputes.dealId });
    if (rows.length > 0) return { created: true, at };
    const same = await this.db.select({ d: dealDisputes.dealId }).from(dealDisputes).where(and(eq(dealDisputes.dealId, dealId), eq(dealDisputes.resolvedTo, to)));
    return same.length > 0 ? { created: false, at: null } : undefined;
  }

  /** 이 거래에서 그 사용자가 준 별점 (없으면 undefined). */
  async ratingFrom(dealId: string, fromUserId: string): Promise<number | undefined> {
    const [row] = await this.db.select({ stars: ratings.stars }).from(ratings).where(and(eq(ratings.dealId, dealId), eq(ratings.fromUserId, fromUserId)));
    return row?.stars;
  }

  async insertRating(row: typeof ratings.$inferInsert): Promise<boolean> {
    const rows = await this.db.insert(ratings).values(row).onConflictDoNothing().returning({ d: ratings.dealId });
    return rows.length > 0;
  }

  /** 평판 재료: 끝난(정산) 거래 수, 받은 별점 평균, 노쇼 수. 판매자 사용자는 매물 주인이다. */
  async reputationOf(userId: string): Promise<{ deals: number; avg: number | null; noShows: number }> {
    const done = await this.db.execute(sql`
      select count(*)::int as n from deals d
      join listings l on l.id = d.listing_id
      join wants w on w.id = d.want_id
      where d.status = 'released' and (l.user_id = ${userId} or w.user_id = ${userId})`);
    const stars = await this.db.execute(sql`select avg(stars)::float8 as avg, count(*)::int as n from ratings where to_user_id = ${userId}`);
    const noShow = await this.db.execute(sql`
      select count(*)::int as n from deals d
      join listings l on l.id = d.listing_id
      where d.no_show = true and l.user_id = ${userId}`);
    const first = <T,>(r: { rows: unknown[] }): T => r.rows[0] as T;
    const avgRow = first<{ avg: number | null; n: number }>(stars);
    return {
      deals: first<{ n: number }>(done).n,
      avg: avgRow.n === 0 ? null : avgRow.avg,
      noShows: first<{ n: number }>(noShow).n,
    };
  }
}
