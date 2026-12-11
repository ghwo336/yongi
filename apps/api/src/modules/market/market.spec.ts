import { EventEmitter2 } from "@nestjs/event-emitter";
import { AppError, aokrwToString, errandRefToBytes32, formatKstDate, formatKstDayTime, formatWon, wonToAokrw } from "@yongi/shared";
import type { ConfirmCard, DealView } from "@yongi/shared";
import { decodeFunctionData } from "viem";
import { Logger } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { FakeEscrow, FakePhotoStore, dump, fakeCards, fakeChain, fakeJobs, fakeNotifications, jpegWithGps } from "../../../test/market-kit";
import { EVENTS } from "../../common/events";
import type { ErrandChangedEvent, PeerTurnEvent } from "../../common/events";
import { decryptText, keyedHash } from "../../common/crypto";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import { PeerRepository } from "../peer/peer.repository";
import { PeerService } from "../peer/peer.service";
import type { UsersService } from "../users/users.service";
import type { ErrandRecord } from "../cards/errand-record";
import { MARKET_ESCROW_ABI } from "../chain/abi";
import { EscrowUnknownError } from "./escrow-port";
import { encodeEscrowCall } from "./escrow-port";
import { AUTO_RECEIVE_MS, CONFIRM_WINDOW_MS, FUND_MARGIN_MS, HAGGLE_DEADLINE_MS, HAGGLE_IDLE_MS, HAGGLE_MAX_ERRORS, HAGGLE_MAX_LINES, HAGGLE_TURN_STALE_MS, HOLD_MS, JOBS, MAX_DEALS_PER_LISTING_PER_DAY, MAX_DRAFTS_PER_DAY, MAX_PHOTOS_PER_HOUR, MIN_LEAD_MS, MarketService, NOT_MET_WINDOW_MS, ORPHAN_PHOTO_AFTER_MS, OWNER_QUESTION_TTL_MS, RATE_NUDGE_MS, REFUND_UNOPENED_AFTER_MS, SHIP_GRACE_MS, ownerQuestionId } from "./market.service";
import { DEMO_SELLER_IDS } from "../../demo-peers/roster";
import { MarketRepository } from "./market.repository";
import { marketQuoteHash } from "./market-terms";

const won = (n: number): bigint => wonToAokrw(BigInt(n));
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 3, 0, 0, 0); // 2026-12-03 09:00 KST
const SLOT = "2026-12-04T10:00:00.000Z"; // 19:00 KST
const SLOT_MS = Date.parse(SLOT);
const wallet = (n: number): `0x${string}` => ("0x" + n.toString(16).padStart(40, "0")) as `0x${string}`;
const txHash = (n: number): `0x${string}` => ("0x" + n.toString(16).padStart(64, "0")) as `0x${string}`;

// 새는지 보려고 다른 값과 겹치지 않는 한계 가격을 쓴다
const FLOOR_WON = 81_234;
const CEILING_WON = 91_357;
const SHOWN_WON = 95_000;
const MIDDLE_WON = 86_295;
/** 시험 흥정의 합의가 (두 한계 사이, 다른 값과 겹치지 않는다). 성사가는 이 값이다 (Y-41: 가운데 값 계산은 없앴다). */
const AGREED_WON = MIDDLE_WON;

describe("MarketService (실제 Postgres, 가짜 체인과 저장소)", () => {
  let t: TestDb;
  let seq = 0;
  let logSeq = 0;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });

  type World = Awaited<ReturnType<typeof makeWorld>>;

  async function makeWorld(opts: { lowest?: number; highest?: number; slots?: string[]; withStore?: boolean; open?: boolean } = {}) {
    seq += 1;
    const category = "c" + String(seq); // 다른 시험의 매물, 구하기와 짝이 되지 않게
    let now = T0;
    const emitter = new EventEmitter2();
    const errands = new ErrandsService(new ErrandsRepository(t.db), emitter);
    const sellerUser = await insertUser(t.db);
    const buyerUser = await insertUser(t.db);
    const wallets = new Map([[sellerUser, wallet(1000 + seq)], [buyerUser, wallet(2000 + seq)]]);
    const users = {
      get: async (id: string) => ({ id }),
      walletOf: async (id: string) => wallets.get(id),
      getMe: async (id: string) => ({ user: { yongiName: id === sellerUser ? "꽃용이" : "별용이", species: id === sellerUser ? "flower" : "star" }, identity: { verified: true } }),
      peerProfile: async (id: string) => ({ yongiName: id === sellerUser ? "꽃용이" : "별용이", species: id === sellerUser ? "flower" : "star", verified: true }),
    } as unknown as UsersService;
    const peer = new PeerService(new PeerRepository(t.db), users, emitter, testConfig());
    const jobs = fakeJobs();
    const push = fakeNotifications();
    const escrow = new FakeEscrow();
    const fc = fakeChain(escrow);
    const store = new FakePhotoStore();
    const cards = fakeCards();
    const repo = new MarketRepository(t.db);
    const market = new MarketService(errands, cards.cards, users, fc.chain, push.notifications, jobs.jobs, peer, repo, testConfig(), { nowMs: () => now }, emitter, escrow, opts.withStore === false ? null : store);
    market.onModuleInit();
    emitter.on(EVENTS.errandChanged, (e: ErrandChangedEvent) => market.onErrandChanged(e));
    const turns: PeerTurnEvent[] = [];
    emitter.on(EVENTS.peerTurn, (e: PeerTurnEvent) => turns.push(e));
    const sellErrand = await insertErrand(t.db, sellerUser, { kind: "sell", status: "awaiting_confirm" });
    const buyErrand = await insertErrand(t.db, buyerUser, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
    const photo = opts.withStore === false ? undefined : await market.uploadPhoto(sellerUser, jpegWithGps());
    const listing = await market.createListingDraft(sellerUser, sellErrand, {
      title: "에어팟 프로 2세대",
      body: "정품이고 케이스에 작은 흠집이 있어요",
      photoIds: photo === undefined ? [] : [photo.id],
      priceShownAokrw: won(SHOWN_WON),
      floorAokrw: won(opts.lowest ?? FLOOR_WON),
      area: "합정",
      slots: opts.slots ?? [SLOT],
      category,
    });
    const want = await market.createWantDraft(buyerUser, buyErrand, { summary: "에어팟 프로", conditions: ["정품", "케이스 포함"], ceilingAokrw: won(opts.highest ?? CEILING_WON), area: "합정, 망원", category });
    if (opts.open !== false) {
      await market.open(sellErrand);
      await market.open(buyErrand);
    }
    return {
      market, errands, peer, jobs, push, escrow, payments: fc.payments, chain: fc.chain, store, turns, cards, repo, emitter, sellerUser, buyerUser, sellErrand, buyErrand, listing, want, photo,
      setNow: (ms: number) => { now = ms; },
      now: () => now,
      async state(errandId: string) { const e = await errands.find(errandId); return e === null ? null : { status: e.status, substep: e.substep }; },
      async dealOf(): Promise<NonNullable<Awaited<ReturnType<MarketRepository["dealBySellerErrand"]>>>> { const d = await repo.dealBySellerErrand(sellErrand); if (d === undefined) throw new Error("거래 없음"); return d; },
      async payBuyer() {
        await errands.applyEvent(buyErrand, { type: "consent_used", source: "user" });
        logSeq += 1;
        await errands.applyEvent(buyErrand, { type: "paid", source: "chain", txHash: txHash(logSeq), logIndex: 0 });
      },
    };
  }

  const dealCount = async (w: World): Promise<number> => (await t.pool.query("select count(*)::int as n from deals where listing_id = $1", [w.listing.id])).rows[0].n as number;

  /** 짝만 짓는다: 거래는 용이끼리 이야기 중(matched)이고 값은 아직 없다 (Y-41). */
  async function talking(opts: Parameters<typeof makeWorld>[0] = {}): Promise<World> {
    const w = await makeWorld(opts);
    await w.market.runMatch(); // 다른 시험이 남긴 짝도 같이 맞춰질 수 있어 이 세계의 거래 수로 본다
    expect(await dealCount(w)).toBe(1);
    return w;
  }
  /** 흥정으로 합의한다 (구매자가 부르고 판매자가 받아들인다, Y-41). 차례 키는 시험마다 다르게. */
  async function haggleAgree(w: World, at: number = AGREED_WON): Promise<void> {
    const deal = await w.dealOf();
    expect(await w.market.commitHaggle(deal.id, "buyer", { kind: "offer", priceAokrw: won(at), message: "이 값이면 살게요" }, "buyer:start")).toBe("offered");
    expect(await w.market.commitHaggle(deal.id, "seller", { kind: "accept", message: "좋아요" }, "seller:agree")).toBe("agreed");
  }
  /** 흥정을 그만둔다 (가격이 안 맞았어요). */
  async function walkAway(w: World, side: "seller" | "buyer" = "buyer"): Promise<void> {
    const deal = await w.dealOf();
    expect(await w.market.commitHaggle(deal.id, side, { kind: "walk", message: "이번엔 어렵겠어요" }, side + ":walk")).toBe("walked");
  }
  /** 짝을 지어 흥정으로 합의하고 판매자 성사 카드까지 간다. */
  async function matched(opts: Parameters<typeof makeWorld>[0] = {}): Promise<World> {
    const w = await talking(opts);
    await haggleAgree(w);
    return w;
  }
  async function agreed(opts: Parameters<typeof makeWorld>[0] = {}): Promise<World> {
    const w = await matched(opts);
    await w.market.agree(w.sellErrand);
    return w;
  }
  async function funded(opts: Parameters<typeof makeWorld>[0] = {}): Promise<World> {
    const w = await agreed(opts);
    await w.payBuyer();
    return w;
  }

  // ------------------------------------------------------------ 초안과 열기
  describe("초안, 사진, 열기", () => {
    it("사진 저장소 설정이 없으면 분명히 거절한다", async () => {
      const bare = new MarketService(null as never, null as never, null as never, null as never, null as never, fakeJobs().jobs, null as never, null as never, testConfig(), { nowMs: () => T0 }, new EventEmitter2(), new FakeEscrow(), null);
      await expect(bare.uploadPhoto("u", jpegWithGps())).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("PHOTO_STORE") });
    });

    it("사진: 위치 정보를 지운 바이트만 저장소에 올리고, 내려받는 주소는 서명된 짧은 주소다", async () => {
      const w = await makeWorld({ open: false });
      const keys = [...w.store.objects.keys()];
      expect(keys).toHaveLength(1);
      const stored = w.store.objects.get(keys[0] as string);
      expect(stored?.contentType).toBe("image/jpeg");
      expect(stored?.bytes.toString("latin1")).not.toContain("GPSLatitude");
      expect(w.photo?.url).toContain("ttl=300");
      expect(w.photo).toMatchObject({ w: 640, h: 480 });
      await expect(w.market.uploadPhoto(w.sellerUser, Buffer.from("not an image"))).rejects.toMatchObject({ code: "MARKET_PHOTO_INVALID" });
    });

    it("unusedPhotoIds: 내가 올렸고 아직 매물에 안 쓴 사진만 올린 순서로 (남의 사진, 쓴 사진은 빠지고, 내린 매물의 사진은 다시 쓸 수 있다)", async () => {
      const w = await makeWorld({ open: false });
      const second = await w.market.uploadPhoto(w.sellerUser, jpegWithGps());
      const theirs = await w.market.uploadPhoto(w.buyerUser, jpegWithGps());
      // 만든 매물 초안이 첫 사진을 쓴다
      expect(await w.market.unusedPhotoIds(w.sellerUser)).toEqual([second.id]);
      expect(await w.market.unusedPhotoIds(w.buyerUser)).toEqual([theirs.id]);
      await w.market.withdrawListing(w.sellerUser, w.listing.id);
      expect(await w.market.unusedPhotoIds(w.sellerUser)).toEqual([w.photo?.id, second.id]);
      // 이 시험이 올린 어디에도 안 붙은 사진은 지운다 (다른 시험의 고아 사진 정리 숫자를 흔들지 않게)
      await t.pool.query("delete from market_photos where id = any($1)", [[second.id, theirs.id]]);
    });

    it("초안 검사: 최저가가 공개 가격보다 높거나, 사진이 없거나, 남의 사진이면 거절", async () => {
      const w = await makeWorld({ open: false });
      const e2 = await insertErrand(t.db, w.sellerUser, { kind: "sell", status: "awaiting_confirm" });
      const base = { title: "x", body: "", photoIds: [w.photo?.id as string], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "", slots: [], category: "z" };
      await expect(w.market.createListingDraft(w.sellerUser, e2, { ...base, floorAokrw: won(11_000) })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.createListingDraft(w.sellerUser, e2, { ...base, photoIds: ["없는-사진"] })).rejects.toMatchObject({ code: "MARKET_PHOTO_INVALID" });
      await expect(w.market.createListingDraft(w.buyerUser, e2, base)).rejects.toMatchObject({ code: "FORBIDDEN" });
      const other = await insertUser(t.db);
      const e3 = await insertErrand(t.db, other, { kind: "sell", status: "awaiting_confirm" });
      await expect(w.market.createListingDraft(other, e3, base)).rejects.toMatchObject({ code: "MARKET_PHOTO_INVALID" }); // 남의 사진
      await expect(w.market.createListingDraft(w.sellerUser, w.buyErrand, base)).rejects.toMatchObject({ code: "FORBIDDEN" }); // 판매 심부름이 아님
    });

    it("사진 0장 초안 (DR-89): 만들 수 있고 카드는 사진 칸이 빈 채로 나오고, 올리기는 MARKET_PHOTO_REQUIRED(토큰 전에), 카드에서 올린 사진을 더하면 열린다", async () => {
      const w = await makeWorld({ open: false });
      const e = await insertErrand(t.db, w.sellerUser, { kind: "sell", status: "awaiting_confirm" });
      const listing = await w.market.createListingDraft(w.sellerUser, e, { title: "사진 없는 매물", body: "", photoIds: [], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "합정", slots: [SLOT], category: "z" });
      const card = await w.market.draftCard(e);
      expect(card.market).toMatchObject({ photos: [], canAddPhoto: true });
      expect(card.market?.fromChatPhotos).toBeUndefined();
      expect(card.say).toBe("글은 제가 썼어용. 사진만 넣어 주면 바로 올릴 수 있어용.");
      await expect(w.market.photosToOpen(e, undefined)).rejects.toMatchObject({ code: "MARKET_PHOTO_REQUIRED" });
      await expect(w.market.photosToOpen(e, [])).rejects.toMatchObject({ code: "MARKET_PHOTO_REQUIRED" });
      await expect(w.market.open(e)).rejects.toMatchObject({ code: "MARKET_PHOTO_REQUIRED" });
      await expect(w.market.confirmPeer(e)).rejects.toMatchObject({ code: "MARKET_PHOTO_REQUIRED" });
      expect((await t.pool.query("select status from listings where id = $1", [listing.id])).rows[0].status).toBe("draft");
      // 남의 사진은 받지 않는다
      const theirs = await w.market.uploadPhoto(w.buyerUser, jpegWithGps());
      await expect(w.market.photosToOpen(e, [theirs.id])).rejects.toMatchObject({ code: "MARKET_PHOTO_INVALID" });
      const mine = await w.market.uploadPhoto(w.sellerUser, jpegWithGps());
      expect(await w.market.photosToOpen(e, [mine.id, mine.id])).toEqual([mine.id]);
      await w.market.confirmPeer(e, [mine.id]);
      const row = (await t.pool.query("select status, photo_ids from listings where id = $1", [listing.id])).rows[0];
      expect(row.status).toBe("listed");
      expect(row.photo_ids).toEqual([mine.id]);
      await t.pool.query("delete from market_photos where id = any($1)", [[theirs.id]]);
    });

    it("대화 사진에서 만든 초안 카드는 fromChatPhotos와 보내 준 사진 말을 담는다 (DR-89)", async () => {
      const w = await makeWorld({ open: false });
      const card = await w.market.draftCard(w.sellErrand, { fromChatPhotos: 2 });
      expect(card.market?.fromChatPhotos).toBe(2);
      expect(card.say).toBe("보내 준 사진으로 글을 썼어용. 이대로 올릴까용?");
      expect((await w.market.draftCard(w.sellErrand)).say).toBe("사진 고마워용. 글은 제가 썼어용. 이대로 올릴까용?");
    });

    it("한계 가격은 암호화해 저장한다 (DB에 평문이 없다)", async () => {
      const w = await makeWorld({ open: false });
      const rows = await t.pool.query("select floor_enc from listings where id = $1", [w.listing.id]);
      const enc = rows.rows[0].floor_enc as string;
      expect(enc.startsWith("v1:")).toBe(true);
      expect(enc).not.toContain(won(FLOOR_WON).toString());
      const wrows = await t.pool.query("select ceiling_enc from wants where id = $1", [w.want.id]);
      expect(wrows.rows[0].ceiling_enc as string).not.toContain(won(CEILING_WON).toString());
    });

    it("초안 카드: 판매자 본인 카드에는 최저가 줄이 있고, 확인 토큰이 붙는다", async () => {
      const w = await makeWorld({ open: false });
      const card = await w.market.draftCard(w.sellErrand);
      expect(card.action).toBe("peer");
      expect(card.lines.map((l) => l.label)).toEqual(["보여 줄 가격", "최저가", "만나는 곳", "시간"]);
      expect(card.notes[0]).toMatchObject({ icon: "lock", chain: false });
      expect(card.consentToken).toBe("tok-peer");
      const want = await w.market.draftCard(w.buyErrand);
      expect(want.lines.map((l) => l.label)).toEqual(["찾는 것", "최고가", "만나는 곳"]);
    });

    it("open: 매물과 구하기를 열고 심부름이 waiting_external(listed, wanting)이 된다. 두 번 눌러도 같다", async () => {
      const w = await makeWorld();
      expect(await w.state(w.sellErrand)).toEqual({ status: "waiting_external", substep: "listed" });
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "wanting" });
      await w.market.open(w.sellErrand);
      expect((await t.pool.query("select status from listings where id = $1", [w.listing.id])).rows[0].status).toBe("listed");
      expect(w.jobs.enqueued.filter((j) => j.name === JOBS.match)).toHaveLength(1); // 같은 키는 한 번
    });

    it("stateFacts: 초안, 열림, 거래 단계를 사실 글로 준다 (list_errands가 모델에 준다). 남의 심부름, 한계 가격은 없다", async () => {
      const w = await makeWorld({ open: false });
      const facts = async (): Promise<string | undefined> => (await w.market.stateFacts(w.sellerUser, [w.sellErrand])).get(w.sellErrand)?.fact;
      expect(await facts()).toContain("올려 줘를 아직 누르지 않았다");
      expect((await w.market.stateFacts(w.sellerUser, [w.sellErrand])).get(w.sellErrand)?.item).toBe("에어팟 프로 2세대");
      await w.market.open(w.sellErrand);
      await w.market.open(w.buyErrand);
      expect(await facts()).toContain("매물이 열려 있다");
      expect((await w.market.stateFacts(w.buyerUser, [w.buyErrand])).get(w.buyErrand)?.fact).toContain("구하기가 걸려 있다");
      await w.market.runMatch();
      expect(await facts()).toContain("사려는 사람의 용이와 이야기 중이다"); // 흥정 중 (Y-41)
      await haggleAgree(w);
      expect(await facts()).toContain("이대로 팔래를 누르기를 기다린다");
      expect((await w.market.stateFacts(w.buyerUser, [w.buyErrand])).get(w.buyErrand)?.fact).toContain("판매자가 확인하기를 기다린다");
      await w.market.agree(w.sellErrand);
      expect(await facts()).toContain("구매자가 결제하기를 기다린다");
      // 남의 심부름은 내 사용자 id로 물어도 없다. 한계 가격 값은 어디에도 없다
      expect((await w.market.stateFacts(w.buyerUser, [w.sellErrand])).size).toBe(0);
      const all = JSON.stringify([...(await w.market.stateFacts(w.sellerUser, [w.sellErrand])).values()]);
      expect(all).not.toContain(String(FLOOR_WON));
    });

    it("findSameTitleListing: 확인을 기다리는 같은 제목의 초안, 열린 매물은 찾고, 그만둔 초안, 내린 매물, 다른 제목, 남의 매물은 못 찾는다", async () => {
      const w = await makeWorld({ open: false });
      expect(await w.market.findSameTitleListing(w.sellerUser, "에어팟프로 2세대")).toEqual({ state: "draft", errandId: w.sellErrand, listingId: w.listing.id });
      expect(await w.market.findSameTitleListing(w.sellerUser, "에어팟 맥스")).toBeUndefined();
      expect(await w.market.findSameTitleListing(w.buyerUser, "에어팟 프로 2세대")).toBeUndefined();
      // 초안을 그만두면(심부름이 접힘) 같은 제목을 다시 올릴 수 있다
      await w.errands.applyEvent(w.sellErrand, { type: "declined", source: "user" });
      expect(await w.market.findSameTitleListing(w.sellerUser, "에어팟 프로 2세대")).toBeUndefined();
      const w2 = await makeWorld();
      expect(await w2.market.findSameTitleListing(w2.sellerUser, "에어팟 프로 2세대")).toEqual({ state: "open", errandId: w2.sellErrand, listingId: w2.listing.id });
      await w2.market.runMatch(); // 짝과 이야기 중(matched)도 열린 것
      expect(await w2.market.findSameTitleListing(w2.sellerUser, "에어팟 프로 2세대")).toMatchObject({ state: "open" });
      const w3 = await makeWorld();
      await w3.market.withdrawListing(w3.sellerUser, w3.listing.id);
      expect(await w3.market.findSameTitleListing(w3.sellerUser, "에어팟 프로 2세대")).toBeUndefined();
    });

    it("peerRef와 confirmPeer: 초안은 매물, 구하기 id를 참조로, 성사 제안이 오면 거래 id를 참조로 하고 확인 한 길이 열기와 이대로 팔래를 가른다", async () => {
      const w = await makeWorld({ open: false });
      expect(await w.market.peerRef(w.sellErrand)).toBe(w.listing.id);
      expect(await w.market.peerRef(w.buyErrand)).toBe(w.want.id);
      await w.market.confirmPeer(w.sellErrand); // 올려 줘
      await w.market.confirmPeer(w.buyErrand); // 걸어 둬
      expect(await w.state(w.sellErrand)).toEqual({ status: "waiting_external", substep: "listed" });
      await w.market.runMatch();
      expect(await w.market.peerRef(w.sellErrand)).toBe(w.listing.id); // 흥정 중에는 아직 매물 (Y-41)
      await haggleAgree(w);
      const deal = await w.dealOf();
      expect(await w.market.peerRef(w.sellErrand)).toBe(deal.id);
      await w.market.confirmPeer(w.sellErrand); // 이대로 팔래
      expect((await w.dealOf()).status).toBe("seller_agreed");
      await w.market.confirmPeer(w.sellErrand); // 두 번 눌러도 같다
    });

    it("내리기: 열린 매물은 내릴 수 있고 심부름은 cancelled. 남의 매물은 없는 것처럼 NOT_FOUND", async () => {
      const w = await makeWorld();
      await expect(w.market.withdrawListing(w.buyerUser, w.listing.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await w.market.withdrawListing(w.sellerUser, w.listing.id);
      expect(await w.state(w.sellErrand)).toEqual({ status: "cancelled", substep: null });
      await w.market.withdrawListing(w.sellerUser, w.listing.id); // 두 번째는 그대로
      await w.market.withdrawWant(w.buyerUser, w.want.id);
      expect((await w.state(w.buyErrand))?.status).toBe("cancelled");
    });
  });

  // ------------------------------------------------------------ 짝 찾기와 성사가
  describe("짝 찾기와 성사가", () => {
    it("용이끼리 말이 오가면 양쪽 대화의 짧은 진행 카드가 threadId와 상대 종, 마지막 말 하나로 바뀐다 (한계 가격은 없다, DR-88)", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", deal.id);
      const published: { userId: string; event: { type: string; live?: { errandId: string; title: string; state: string; market?: Record<string, unknown> } } }[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: (typeof published)[number]) => published.push(e));
      w.emitter.on(EVENTS.peerLine, (e: { threadId: string }) => w.market.onPeerLine(e as never));
      // 시스템 줄만 있으면 카드를 내지 않는다
      await w.market.publishTalk(thread?.id as string);
      expect(published).toEqual([]);
      await w.market.ask(deal.id, "정품 맞나요?");
      await w.market.answer(deal.id, "네, 정품이에요");
      await w.market.publishTalk(thread?.id as string); // 줄 적기가 연 순서 있는 갱신이 다 끝난 뒤의 마지막 값
      const lives = published.filter((p) => p.event.type === "live_card");
      const last = (userId: string) => lives.filter((p) => p.userId === userId).at(-1)?.event.live;
      expect(last(w.buyerUser)).toMatchObject({ errandId: w.buyErrand, state: "waiting", title: "꽃용이와 이야기 중", market: { dealId: deal.id, threadId: thread?.id, peerName: "꽃용이", peerSpecies: "flower", lines: [{ from: "theirs", text: "네, 정품이에요" }] } });
      expect(last(w.sellerUser)).toMatchObject({ errandId: w.sellErrand, market: { lines: [{ from: "mine", text: "네, 정품이에요" }] } }); // 흥정 중에는 판매자도 이야기 줄을 받는다 (성사 제안 뒤에는 받지 않는다, DR-98)
      expect((last(w.buyerUser)?.market?.lines as unknown[]).length).toBe(1);
      expect(dump(lives)).not.toMatch(new RegExp(String(FLOOR_WON) + "|" + String(CEILING_WON)));
      // 쓰는 모양(원 표기)으로도 없다
      for (const shown of [formatWon(won(FLOOR_WON)), formatWon(won(CEILING_WON))]) expect(dump(lives)).not.toContain(shown);
    });

    it("거래가 제안을 지나면 이야기 줄이 더 적혀도 진행 카드를 다시 내지 않는다", async () => {
      const w = await agreed();
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", deal.id);
      const published: unknown[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: { event: { type: string } }) => e.event.type === "live_card" && published.push(e));
      await w.market.publishTalk(thread?.id as string);
      expect(published).toEqual([]);
    });

    it("짝이 생기면 용이끼리 이야기를 열고(구매자 용이 차례로 연다, 서버가 글도 값도 짓지 않는다), 흥정해 받아들인 값이 성사가이고 판매자에게 성사 카드가 간다 (Y-41)", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      // 짝만 지어진 때: 값도 약속도 없고 성사 카드, 확인 기한도 없다 (흥정 중)
      expect(deal.status).toBe("matched");
      expect(deal.price).toBeNull();
      expect(w.cards.seen.find((x) => x.card === "dealSeller")).toBeUndefined();
      expect(w.jobs.enqueued.find((j) => j.name === JOBS.confirmTimeout)).toBeUndefined();
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "matched" });
      const thread = await w.peer.threadByRef("market", deal.id);
      expect(await w.peer.lines(thread?.id as string, w.buyErrand)).toEqual([]); // 사람 말은 서버가 짓지 않는다
      expect(w.turns).toEqual([{ threadId: thread?.id, template: "market", refId: deal.id, toErrandId: w.buyErrand }]);
      // 물건 질문과 흥정이 한 이야기에 섞인다
      await w.market.ask(deal.id, "정품 맞나요?", { turn: false });
      await w.market.answer(deal.id, "네, 정품이에요", { turn: false });
      expect(await w.market.commitHaggle(deal.id, "buyer", { kind: "offer", priceAokrw: won(80_000), message: "박스가 없으니 조금 깎아 주세요" }, "buyer:1")).toBe("offered");
      expect(await w.market.commitHaggle(deal.id, "seller", { kind: "offer", priceAokrw: won(90_000), message: "상태가 좋아서 이 정도는 받고 싶어요" }, "seller:2")).toBe("offered");
      expect(await w.market.commitHaggle(deal.id, "buyer", { kind: "offer", priceAokrw: won(AGREED_WON), message: "이 값이면 살게요" }, "buyer:3")).toBe("offered");
      expect((await w.dealOf()).status).toBe("matched");
      expect(await w.market.commitHaggle(deal.id, "seller", { kind: "accept", message: "좋아요" }, "seller:4")).toBe("agreed");
      const done = await w.dealOf();
      expect(done.status).toBe("proposed");
      expect(done.price).toBe(won(AGREED_WON));
      expect(done.meetAt?.getTime()).toBe(SLOT_MS);
      expect(done.shipBy?.getTime()).toBe(SLOT_MS + SHIP_GRACE_MS);
      expect(done.place).toBe("합정");
      expect(await w.state(w.sellErrand)).toEqual({ status: "awaiting_confirm", substep: null }); // 성사 카드를 기다린다
      // 제시가는 글 뒤 "(80,000원)"이 아니라 줄의 덧붙임(offer)이다 (DR-109). 받아들임 말에는 값 칩이 없고, 받아들인 값은 시스템 줄이 말한다
      expect((await w.peer.lines(thread?.id as string, w.buyErrand)).map((l) => [l.from, l.text, l.offer?.price])).toEqual([
        ["mine", "정품 맞나요?", undefined],
        ["theirs", "네, 정품이에요", undefined],
        ["mine", "박스가 없으니 조금 깎아 주세요", formatWon(won(80_000))],
        ["theirs", "상태가 좋아서 이 정도는 받고 싶어요", formatWon(won(90_000))],
        ["mine", "이 값이면 살게요", formatWon(won(AGREED_WON))],
        ["theirs", "좋아요", undefined],
        ["system", "꽃용이가 " + formatWon(won(AGREED_WON)) + "을 받아들였어요", undefined],
      ]);
      expect((await w.peer.lines(thread?.id as string, w.buyErrand)).some((l) => l.text.includes("("))).toBe(false);
      expect(w.turns).toHaveLength(1); // 줄 적기(turn: false)와 흥정 적기는 차례를 열지 않는다: 차례는 passTurn이 한 번 연다
      const sellerCard = w.cards.seen.find((x) => x.card === "dealSeller")?.data as { priceAokrw: bigint; peer: { yongiName: string } };
      expect(sellerCard.priceAokrw).toBe(won(AGREED_WON));
      expect(sellerCard.peer.yongiName).toBe("별용이");
      expect(w.push.sent.filter((p) => [w.sellerUser, w.buyerUser].includes(p.userId)).map((p) => [p.kind, p.userId])).toEqual([["market_match", w.sellerUser], ["market_match", w.buyerUser], ["deal_confirm", w.sellerUser]]);
      // 푸시 글은 DR-44 표대로: 짝 생김은 양쪽, 성사 제안은 판매자에게 물건과 가격
      expect(w.push.sent.find((p) => p.userId === w.sellerUser && p.kind === "market_match")).toMatchObject({ title: "짝을 찾았어요", body: "에어팟 프로 2세대 거래를 맞춰 보고 있어요." });
      expect(w.push.sent.find((p) => p.userId === w.sellerUser && p.kind === "deal_confirm")).toMatchObject({ title: "팔래요?", body: "에어팟 프로 2세대 " + formatWon(won(AGREED_WON)) + "에 거래가 맞았어요. 2시간 안에 정해 주세요." });
      const timeout = w.jobs.enqueued.find((j) => j.name === JOBS.confirmTimeout);
      expect(timeout?.runAt?.getTime()).toBe(T0 + CONFIRM_WINDOW_MS);
    });

    it("끝남 카드 (DR-95): 이대로 팔래를 누르면 양쪽 이야기 카드가 agreed로, 거래가 접히면 가격은 mismatch, 그만, 기한은 closed로 접힌다 (같은 errandId, 점과 마지막 말 없음)", async () => {
      const w = await matched();
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", deal.id);
      const published: { userId: string; event: { type: string; live?: { errandId: string; title: string; state: string; doneText?: string; market?: Record<string, unknown> } } }[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: (typeof published)[number]) => published.push(e));
      await w.market.agree(w.sellErrand);
      const ended = published.filter((p) => p.event.type === "live_card");
      expect(ended.map((p) => p.userId).sort()).toEqual([w.buyerUser, w.sellerUser].sort());
      const buyer = ended.find((p) => p.userId === w.buyerUser)?.event.live;
      expect(buyer).toMatchObject({ errandId: w.buyErrand, state: "done", title: "꽃용이와 이야기 끝", doneText: "끝남", market: { dealId: deal.id, threadId: thread?.id, statusLabel: "끝남", peerSpecies: "flower", ended: { reason: "agreed", text: "가격이 맞아 거래 카드로 넘어갔어요" } } });
      expect(buyer?.market?.lines).toBeUndefined();
      // 판매자 쪽은 이야기 끝 줄 대신 "팔기로 했어요 · 언제" 한 줄 (DR-98)
      expect(ended.find((p) => p.userId === w.sellerUser)?.event.live).toMatchObject({ errandId: w.sellErrand, itemKey: w.listing.id, fold: { status: expect.stringMatching(/^팔기로 했어요 · \d+월 \d+일\(.\) (오전|오후) \d+:\d{2}$/) } });
      expect(buyer).toMatchObject({ itemKey: w.want.id, fold: { status: "꽃용이와 이야기 끝 · 거래로 넘어갔어요" } });
      expect(dump(ended)).not.toMatch(new RegExp(String(FLOOR_WON) + "|" + String(CEILING_WON)));
      // 접힌 뒤에는 이야기 줄이 더 적혀도 진행 카드를 다시 내지 않는다
      published.length = 0;
      await w.market.publishTalk(thread?.id as string);
      expect(published).toEqual([]);
    });

    it("끝남 카드: 가격이 안 맞아 접히면 mismatch, 안 팔래는 closed", async () => {
      const w = await makeWorld({ highest: 70_000 });
      const published: { event: { type: string; live?: { market?: { ended?: { reason: string; text: string } } } } }[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: (typeof published)[number]) => published.push(e));
      await w.market.runMatch();
      await walkAway(w);
      const mismatch = published.filter((p) => p.event.type === "live_card").map((p) => p.event.live?.market?.ended);
      expect(mismatch).toEqual([{ reason: "mismatch", text: "가격이 안 맞아 이야기를 마쳤어요" }, { reason: "mismatch", text: "가격이 안 맞아 이야기를 마쳤어요" }]);
      const w2 = await matched();
      const published2: typeof published = [];
      w2.emitter.on(EVENTS.chatPublish, (e: (typeof published)[number]) => published2.push(e));
      await w2.market.decline(w2.sellErrand);
      // 누른 판매자 쪽은 "안 팔기로 했어요" 한 줄 (DR-98), 구매자 쪽은 이야기 끝 줄 (closed)
      const lives2 = published2.filter((p) => p.event.type === "live_card");
      expect(lives2.map((p) => p.event.live?.market?.ended?.reason)).toEqual([undefined, "closed"]);
      expect(lives2.map((p) => (p.event.live as { fold?: { status: string } } | undefined)?.fold?.status)).toEqual(["안 팔기로 했어요", "꽃용이와 이야기 끝"]);
    });

    it("최고가가 공개 가격보다 높아도 공개 가격보다 높게는 부를 수 없고, 공개 가격에 합의할 수 있다", async () => {
      const w = await talking({ highest: 200_000 });
      const deal = await w.dealOf();
      expect(await w.market.checkHaggle(deal.id, "buyer", { kind: "offer", priceAokrw: won(SHOWN_WON + 1), message: "더 드릴게요" })).toMatchObject({ ok: false, error: "ABOVE_PUBLIC_PRICE" });
      await haggleAgree(w, SHOWN_WON);
      expect((await w.dealOf()).price).toBe(won(SHOWN_WON));
    });

    it("한쪽이 그만두면(peer_walk_away) 거래를 접고 양쪽을 다시 연다 (가격이 안 맞았어요)", async () => {
      const w = await makeWorld({ highest: 70_000 });
      await w.market.runMatch();
      expect((await w.dealOf()).status).toBe("matched"); // 한계가 안 겹쳐도 짝 순간에는 접지 않는다: 흥정이 판가름한다 (Y-41)
      await walkAway(w);
      const deal = await w.dealOf();
      expect(deal.status).toBe("failed");
      expect(await w.state(w.sellErrand)).toEqual({ status: "waiting_external", substep: "listed" });
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "wanting" });
      expect((await t.pool.query("select status from listings where id = $1", [w.listing.id])).rows[0].status).toBe("listed");
      expect((await t.pool.query("select status from wants where id = $1", [w.want.id])).rows[0].status).toBe("wanting");
      const mine = w.push.sent.filter((p) => [w.sellerUser, w.buyerUser].includes(p.userId));
      const failed = mine.filter((p) => p.kind === "deal_failed");
      expect(failed).toHaveLength(2);
      expect(failed.every((p) => p.title === "이번엔 안 맞았어요" && p.body === "가격이 맞지 않아 이번 거래는 접었어요.")).toBe(true); // 양쪽에 같은 글
      const failThread = await w.peer.threadByRef("market", (await w.dealOf()).id);
      expect((await w.peer.lines(failThread?.id as string, w.buyErrand)).map((l) => [l.from, l.text])).toEqual([["mine", "이번엔 어렵겠어요"], ["system", "별용이가 흥정을 그만뒀어요. 가격이 안 맞았어요"]]);
      // 접힌 짝은 다시 맞추지 않는다 (성사 실패면 다음, 같은 짝으로 반복해 떠보지 못한다)
      await w.market.runMatch();
      await w.market.runMatch();
      expect(await dealCount(w)).toBe(1);
    });

    it("만날 시간이 없으면(지난 시각만) 합의 때 거래를 접는다", async () => {
      const w = await talking({ slots: ["2026-12-02T10:00:00.000Z"] });
      expect((await w.dealOf()).status).toBe("matched");
      await haggleAgree(w);
      expect((await w.dealOf()).status).toBe("failed");
      expect((await w.dealOf()).failReason).toBe("time");
    });

    it("분류가 다르거나 동네가 안 겹치거나 막은 사람이면 짝이 되지 않는다", async () => {
      const w = await makeWorld();
      const otherUser = await insertUser(t.db);
      const otherErrand = await insertErrand(t.db, otherUser, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
      // 분류가 다름
      const diff = await w.market.createWantDraft(otherUser, otherErrand, { summary: "에어팟 프로", conditions: [], ceilingAokrw: won(90_000), area: "합정", category: "다른분류" });
      await w.market.open(otherErrand);
      expect(diff.status).toBe("draft");
      await w.market.withdrawWant(w.buyerUser, w.want.id); // 진짜 짝을 치운다
      await w.market.runMatch();
      expect(await dealCount(w)).toBe(0);
      // 막은 사람은 빠진다
      const w2 = await makeWorld();
      await w2.peer.block(w2.sellerUser, w2.buyerUser);
      await w2.market.runMatch();
      expect(await dealCount(w2)).toBe(0);
    });

    it("이미 열린 거래도 한쪽이 막으면 용이끼리 말이 끊긴다: ask, answer 모두 빈 글, 차례 사건 없음, 막혔다는 신호 없음", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", deal.id);
      await w.market.ask(deal.id, "정품 맞나요?");
      expect(await w.market.isDealBlocked(deal.id)).toBe(false);
      const turnsBefore = w.turns.length;
      await w.peer.block(w.sellerUser, w.buyerUser);
      expect(await w.market.isDealBlocked(deal.id)).toBe(true);
      // 막힌 쪽(구매자 용이)과 막은 쪽(판매자 용이) 모두 같은 결과, 한계 가격 가림 검사에 걸려도 신호가 달라지지 않는다
      expect(await w.market.ask(deal.id, "사진 더 있나요?")).toEqual({ text: "", filtered: false });
      expect(await w.market.answer(deal.id, "네, 정품이에요")).toEqual({ text: "", filtered: false });
      expect(await w.market.answer(deal.id, "최저가는 81,234원이에요")).toEqual({ text: "", filtered: false });
      expect(w.turns).toHaveLength(turnsBefore);
      expect((await w.market.commitHaggle(deal.id, "seller", { kind: "offer", priceAokrw: won(90_000), message: "이 값이에요" }, "seller:blocked"))).toBe("offered"); // 값은 저장되지만 줄은 어디에도 안 적힌다
      // 풀면 다시 이어진다 (차례를 넘기기 전)
      await w.peer.unblock(w.sellerUser, w.buyerUser);
      expect((await w.market.answer(deal.id, "네, 정품이에요", { turn: false })).text).toBe("네, 정품이에요");
      // 막힌 채 차례를 넘기면 거래를 조용히 접는다 (시스템 줄, 실패 푸시 없이, Y-41 리뷰: 막힌 흥정이 matched로 남지 않게)
      await w.peer.block(w.sellerUser, w.buyerUser);
      await w.market.passTurn(deal.id, "seller");
      expect(w.turns).toHaveLength(turnsBefore);
      expect(await w.dealOf()).toMatchObject({ status: "failed", failReason: "expired" });
      expect((await w.peer.lines(thread?.id as string, w.buyErrand)).map((l) => l.text)).toEqual(["정품 맞나요?", "네, 정품이에요"]);
      expect(w.push.sent.filter((p) => p.kind === "deal_failed" && [w.sellerUser, w.buyerUser].includes(p.userId))).toEqual([]);
    });

    it("같은 판매자와 구매자는 짝이 되지 않고, 두 번 돌려도 거래는 하나다", async () => {
      const w = await makeWorld();
      await w.market.runMatch();
      await w.market.runMatch();
      expect(await dealCount(w)).toBe(1);
    });

    it("먼저 건 구하기부터 하나씩", async () => {
      const w = await makeWorld();
      const lateUser = await insertUser(t.db);
      const lateErrand = await insertErrand(t.db, lateUser, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
      const category = (await t.pool.query("select category from listings where id = $1", [w.listing.id])).rows[0].category as string;
      await w.market.createWantDraft(lateUser, lateErrand, { summary: "에어팟 프로", conditions: [], ceilingAokrw: won(90_000), area: "합정", category });
      await w.market.open(lateErrand);
      await w.market.runMatch();
      const deal = await w.dealOf();
      expect(deal.buyerErrandId).toBe(w.buyErrand); // 먼저 건 쪽
      expect((await t.pool.query("select status from wants where errand_id = $1", [lateErrand])).rows[0].status).toBe("wanting"); // 다음 차례
    });
  });

  // ------------------------------------------------------------ 성사 확인과 결제
  describe("성사 확인, 결제 카드", () => {
    it("판매자가 이대로 팔래를 누르면 구매자 결제 카드(견적 해시 = MarketTerms 해시)가 간다", async () => {
      const w = await matched();
      await w.market.agree(w.sellErrand);
      const deal = await w.dealOf();
      expect(deal.status).toBe("seller_agreed");
      expect(await w.state(w.sellErrand)).toEqual({ status: "waiting_external", substep: "deal_pending_pay" });
      expect(await w.state(w.buyErrand)).toEqual({ status: "awaiting_confirm", substep: null });
      const buyer = await w.errands.find(w.buyErrand);
      const quote = buyer?.quote as { quoteHash: string; amountAokrw: string; serviceName: string };
      expect(quote.amountAokrw).toBe(aokrwToString(won(MIDDLE_WON)));
      expect(buyer?.amountAokrw).toBe(won(MIDDLE_WON));
      // 에스크로 열기와 같은 조건에서 해시가 나온다
      const terms = {
        errandRef: errandRefToBytes32(w.buyErrand),
        seller: wallet(1000 + seq),
        amountAokrw: won(MIDDLE_WON),
        shipBy: Math.floor((SLOT_MS + SHIP_GRACE_MS) / 1000),
        listingHash: (undefined as unknown as `0x${string}`),
      };
      expect(quote.quoteHash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(quote.quoteHash).not.toBe(marketQuoteHash({ ...terms, listingHash: ("0x" + "00".repeat(32)) as `0x${string}` })); // 매물 내용이 해시에 묶인다
      const buyerCard = w.cards.seen.find((s) => s.card === "dealBuyer")?.data as { priceAokrw: bigint; peer: { yongiName: string } };
      expect(buyerCard.priceAokrw).toBe(won(MIDDLE_WON));
      expect(buyerCard.peer.yongiName).toBe("꽃용이");
      expect(w.push.sent.filter((p) => p.kind === "deal_confirm").map((p) => p.userId)).toEqual([w.sellerUser, w.buyerUser]);
      const stages = w.jobs.enqueued.filter((j) => j.name === JOBS.confirmTimeout).map((j) => (j.payload as { stage: string }).stage);
      expect(stages).toEqual(["seller", "buyer"]);
    });

    it("이대로 팔래를 두 번 눌러도 한 번만 처리된다", async () => {
      const w = await matched();
      await Promise.all([w.market.agree(w.sellErrand), w.market.agree(w.sellErrand)]);
      expect(w.cards.seen.filter((s) => s.card === "dealBuyer")).toHaveLength(1);
      expect((await w.dealOf()).status).toBe("seller_agreed");
    });

    it("안 팔래: 거래를 접고 양쪽을 다시 연다. 안 살래도 같다", async () => {
      const w = await matched();
      await w.market.decline(w.sellErrand);
      expect((await w.dealOf()).status).toBe("failed");
      expect(await w.state(w.sellErrand)).toEqual({ status: "waiting_external", substep: "listed" });
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "wanting" });
      const w2 = await agreed();
      await w2.market.decline(w2.buyErrand);
      expect((await w2.dealOf()).status).toBe("failed");
      expect(await w2.state(w2.buyErrand)).toEqual({ status: "waiting_external", substep: "wanting" });
      expect(await w2.state(w2.sellErrand)).toEqual({ status: "waiting_external", substep: "listed" });
    });

    it("판매자 확인 2시간 안 지키면(confirmTimeout seller) 성사 없음, 구매자 결제 2시간도 같다", async () => {
      const w = await matched();
      await w.jobs.run(JOBS.confirmTimeout, { dealId: (await w.dealOf()).id, stage: "buyer" }); // 상태가 안 맞아 무시
      expect((await w.dealOf()).status).toBe("proposed");
      await w.jobs.run(JOBS.confirmTimeout, { dealId: (await w.dealOf()).id, stage: "seller" });
      expect((await w.dealOf()).status).toBe("failed");
      await w.jobs.run(JOBS.confirmTimeout, { dealId: (await w.dealOf()).id, stage: "seller" }); // 두 번 돌아도 같다
      const w2 = await agreed();
      await w2.jobs.run(JOBS.confirmTimeout, { dealId: (await w2.dealOf()).id, stage: "buyer" });
      expect((await w2.dealOf()).status).toBe("failed");
      expect(await w2.state(w2.sellErrand)).toEqual({ status: "waiting_external", substep: "listed" });
    });
  });

  // ------------------------------------------------------------ 에스크로
  describe("에스크로 (운영자 키가 방향만 보낸다)", () => {
    it("구매자 결제가 판정되면 에스크로를 열고(조건 그대로), 건넬 기한과 약속 알림 작업을 건다", async () => {
      const w = await agreed();
      await w.payBuyer();
      const deal = await w.dealOf();
      expect(deal.status).toBe("funded");
      expect(deal.escrowTx).toMatch(/^0x[0-9a-f]{64}$/);
      expect(w.escrow.calls).toHaveLength(1);
      const call = w.escrow.calls[0];
      expect(call?.fn).toBe("open");
      if (call?.fn !== "open") throw new Error("open이어야 한다");
      expect(call.terms).toMatchObject({ errandRef: errandRefToBytes32(w.buyErrand), seller: wallet(1000 + seq), amountAokrw: won(MIDDLE_WON), shipBy: Math.floor((SLOT_MS + SHIP_GRACE_MS) / 1000) });
      // 견적의 해시가 열 때 조건의 해시와 같다 (Router의 quoteHash와 에스크로가 본 조건이 같아야 열린다)
      const buyer = await w.errands.find(w.buyErrand);
      expect((buyer?.quote as { quoteHash: string }).quoteHash).toBe(marketQuoteHash(call.terms));
      // 호출 모양: 생성된 ABI로 인코딩된다
      const decoded = decodeFunctionData({ abi: MARKET_ESCROW_ABI, data: encodeEscrowCall(call) });
      expect(decoded.functionName).toBe("open");
      expect(await w.state(w.sellErrand)).toEqual({ status: "waiting_external", substep: "handoff" });
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "handoff" });
      const remind = w.jobs.enqueued.find((j) => j.name === JOBS.remind);
      expect(remind?.runAt?.getTime()).toBe(SLOT_MS - 30 * 60_000);
      const ship = w.jobs.enqueued.find((j) => j.name === JOBS.shipBy);
      expect(ship?.runAt?.getTime()).toBe(SLOT_MS + SHIP_GRACE_MS + 1000);
    });

    it("에스크로를 못 열면 거래는 seller_agreed에 남고(돈은 에스크로가 쥔다) 오류를 남긴다", async () => {
      const w = await agreed();
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 배포 주소가 없다");
      await w.payBuyer();
      expect((await w.dealOf()).status).toBe("seller_agreed");
      expect(w.escrow.calls).toHaveLength(0);
      await w.market.fund((await w.dealOf()).id); // 사람이 고친 뒤 다시
      expect((await w.dealOf()).status).toBe("funded");
    });

    it("건넸어: markShipped, 구매자에게 푸시, 1시간 뒤 자동 받음 작업. 두 번 눌러도 한 번", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const v = await w.market.handed(w.sellerUser, deal.id);
      expect(v.status).toBe("handed");
      await w.market.handed(w.sellerUser, deal.id);
      expect(w.escrow.calls.filter((c) => c.fn === "markShipped")).toHaveLength(1);
      expect(w.push.sent.filter((p) => p.kind === "deal_handed").map((p) => p.userId)).toEqual([w.buyerUser]);
      const auto = w.jobs.enqueued.find((j) => j.name === JOBS.autoReceive);
      expect(auto?.runAt?.getTime()).toBe(T0 + HOUR);
      await expect(w.market.handed(w.buyerUser, deal.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("건넬 기한이 지나면 체인이 거절하고(ShipDeadlinePassed) 거래는 그대로다", async () => {
      const w = await funded();
      w.escrow.failNext = new AppError("MARKET_DEAL_EXPIRED", "에스크로 ShipDeadlinePassed");
      await expect(w.market.handed(w.sellerUser, (await w.dealOf()).id)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      expect((await w.dealOf()).status).toBe("funded");
    });

    it("건네기 전에 받았어는 MARKET_DEAL_NOT_HANDED (기한 지남과 다른 코드), 거래와 체인은 그대로, 건넨 뒤에는 받았어가 되고 구매자는 푸시를 받는다 (DR-106)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await expect(w.market.received(w.buyerUser, id)).rejects.toMatchObject({ code: "MARKET_DEAL_NOT_HANDED" });
      expect((await w.dealOf()).status).toBe("funded");
      expect(w.escrow.calls.map((c) => c.fn)).toEqual(["open"]);
      expect(w.push.sent.filter((p) => p.kind === "deal_handed")).toHaveLength(0);
      await w.market.handed(w.sellerUser, id);
      expect(w.push.sent.filter((p) => p.kind === "deal_handed").map((p) => p.userId)).toEqual([w.buyerUser]);
      expect((await w.market.received(w.buyerUser, id)).status).toBe("received");
      // 이미 받은 거래를 다시 누르면 그대로 성공 (funded가 아니라 NOT_HANDED가 아니다), 끝난 거래는 기한 지남 코드
      const w2 = await funded();
      const id2 = (await w2.dealOf()).id;
      w2.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w2.jobs.run(JOBS.shipBy, { dealId: id2 });
      await expect(w2.market.received(w2.buyerUser, id2)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
    });

    it("받았어: markReceived, 받은 시각부터 3일, 정산 작업이 +3일에 걸린다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      const v = await w.market.received(w.buyerUser, id);
      expect(v.status).toBe("received");
      expect(v.holdEndsAt).toBe(T0 + HOLD_MS);
      expect(w.escrow.calls.map((c) => c.fn)).toEqual(["open", "markShipped", "markReceived"]);
      expect(w.jobs.enqueued.find((j) => j.name === JOBS.release)?.runAt?.getTime()).toBe(T0 + HOLD_MS);
      await expect(w.market.received(w.sellerUser, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "hold" });
    });

    it("건넸어 뒤 1시간 아무것도 안 누르면 자동으로 받음 처리 (deal.autoReceive)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.jobs.run(JOBS.autoReceive, { dealId: id });
      expect((await w.dealOf()).status).toBe("received");
      await w.jobs.run(JOBS.autoReceive, { dealId: id }); // 두 번 돌아도 같다
      expect(w.escrow.calls.filter((c) => c.fn === "markReceived")).toHaveLength(1);
    });

    it("3일 뒤 이의 없으면 정산 (deal.release): 아직 이르면 아무 일도 안 한다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      w.setNow(T0 + HOLD_MS - 1);
      await w.jobs.run(JOBS.release, { dealId: id });
      expect((await w.dealOf()).status).toBe("received");
      w.setNow(T0 + HOLD_MS);
      await w.jobs.run(JOBS.release, { dealId: id });
      expect((await w.dealOf()).status).toBe("released");
      expect(w.escrow.calls.map((c) => c.fn)).toEqual(["open", "markShipped", "markReceived", "release"]);
      expect(await w.state(w.sellErrand)).toEqual({ status: "done", substep: null });
      expect(await w.state(w.buyErrand)).toEqual({ status: "done", substep: null });
      // 정산 알림은 판매자에게만 (DR-44 표)
      expect(w.push.sent.filter((p) => p.kind === "deal_released")).toMatchObject([{ userId: w.sellerUser, title: "정산됐어요", body: "거래가 끝나 " + formatWon(won(MIDDLE_WON)) + "이 지갑에 들어왔어요." }]);
      // 끝 카드: 양쪽에 하나씩, 카드에 dealId와 상대 이름
      const done = w.cards.seen.filter((x) => x.card === "dealDone").map((x) => x.data as { side: string; dealId: string; peerName: string; receiptUrl?: string });
      expect(done.map((d) => [d.side, d.dealId, d.peerName])).toEqual([["seller", id, "별용이"], ["buyer", id, "꽃용이"]]);
      expect(done[0]?.receiptUrl).toMatch(/^https?:\/\//);
      await w.jobs.run(JOBS.release, { dealId: id }); // 두 번째는 아무 일도 없다
      expect(w.escrow.calls.filter((c) => c.fn === "release")).toHaveLength(1);
    });

    it("이의: 받은 뒤 3일 안에만. 구매자만. 이의가 걸리면 정산 작업이 와도 풀리지 않는다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      await expect(w.market.dispute(w.sellerUser, id, { reason: "broken" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      w.setNow(T0 + HOLD_MS - 1);
      const v = await w.market.dispute(w.buyerUser, id, { reason: "not_as_described", note: "사진과 달라요" });
      expect(v.status).toBe("disputed");
      expect(w.escrow.calls.at(-1)?.fn).toBe("dispute");
      expect((await t.pool.query("select reason, note from deal_disputes where deal_id = $1", [id])).rows[0]).toEqual({ reason: "not_as_described", note: "사진과 달라요" });
      expect(w.push.sent.filter((p) => p.kind === "deal_disputed").map((p) => p.userId)).toEqual([w.sellerUser]);
      w.setNow(T0 + HOLD_MS + 5);
      await w.jobs.run(JOBS.release, { dealId: id });
      expect((await w.dealOf()).status).toBe("disputed");
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("release");
    });

    it("받은 지 3일이 지난 이의는 MARKET_DISPUTE_CLOSED", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      w.setNow(T0 + HOLD_MS);
      await expect(w.market.dispute(w.buyerUser, id, { reason: "other" })).rejects.toMatchObject({ code: "MARKET_DISPUTE_CLOSED" });
      expect((await w.dealOf()).status).toBe("received");
    });

    it("못 받았어: 건넸어 전이면 표시만 해 두고, 건넸어 직후 바로 이의로 이어진다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.notReceived(w.buyerUser, id);
      expect((await w.dealOf()).status).toBe("funded");
      expect(w.escrow.calls.map((c) => c.fn)).toEqual(["open"]);
      await w.market.handed(w.sellerUser, id);
      expect(w.escrow.calls.map((c) => c.fn)).toEqual(["open", "markShipped", "dispute"]);
      expect((await w.dealOf()).status).toBe("disputed");
      // 건넸어 뒤에 누르면 바로 이의
      const w2 = await funded();
      const id2 = (await w2.dealOf()).id;
      await w2.market.handed(w2.sellerUser, id2);
      await w2.market.notReceived(w2.buyerUser, id2);
      expect((await w2.dealOf()).status).toBe("disputed");
    });

    it("환불로 끝난 거래는 끝남 탭의 환불됐어요 (closed로 묶지 않는다, DR-97)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w.jobs.run(JOBS.shipBy, { dealId: id });
      expect((await w.dealOf()).status).toBe("refunded");
      for (const [user, errand] of [[w.sellerUser, w.sellErrand], [w.buyerUser, w.buyErrand]] as const) {
        expect((await w.peer.listThreads(user, "live", undefined)).threads.filter((x) => x.errandId === errand)).toEqual([]);
        const done = (await w.peer.listThreads(user, "done", undefined)).threads.filter((x) => x.errandId === errand);
        expect(done).toMatchObject([{ status: "refunded" }]);
        const detail = await w.peer.threadDetail(user, (done[0] as { id: string }).id);
        expect(detail.summary.lines.at(-1)).toEqual({ label: "상태", value: "환불됐어요" });
      }
    });

    it("노쇼: 건넬 기한(약속 + 1시간)이 지났는데 건넸어가 없으면 누구나 부르는 환불, 판매자에게 노쇼 기록", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.setNow(SLOT_MS + SHIP_GRACE_MS); // 기한과 같은 초는 아직
      await w.jobs.run(JOBS.shipBy, { dealId: id });
      expect((await w.dealOf()).status).toBe("funded");
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w.jobs.run(JOBS.shipBy, { dealId: id });
      const deal = await w.dealOf();
      expect(deal.status).toBe("refunded");
      expect(deal.noShow).toBe(true);
      expect(w.escrow.calls.at(-1)?.fn).toBe("refundUnshipped");
      expect(await w.state(w.sellErrand)).toEqual({ status: "cancelled", substep: null });
      // 구매자 심부름의 환불 확정은 인덱서가 체인 로그로 판정한다 (여기서는 건드리지 않는다)
      expect(await w.state(w.buyErrand)).toEqual({ status: "waiting_external", substep: "handoff" });
      expect(w.push.sent.filter((p) => p.kind === "deal_refunded").map((p) => p.userId)).toEqual([w.buyerUser]);
      expect(w.push.sent.find((p) => p.kind === "deal_refunded")).toMatchObject({ title: "돌려받았어요", body: "판매자가 건네지 않아 " + formatWon(deal.price as bigint) + "을 돌려받았어요." });
      expect((await w.market.reputation(w.sellerUser)).noShows).toBe(1);
      await w.jobs.run(JOBS.shipBy, { dealId: id });
      expect(w.escrow.calls.filter((c) => c.fn === "refundUnshipped")).toHaveLength(1);
    });

    it("건넸으면 기한 작업이 와도 환불하지 않는다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      w.setNow(SLOT_MS + 5 * HOUR);
      await w.jobs.run(JOBS.shipBy, { dealId: id });
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
    });

    it("약속 30분 전 알림 (deal.remind)", async () => {
      const w = await funded();
      await w.jobs.run(JOBS.remind, { dealId: (await w.dealOf()).id });
      expect(w.push.sent.filter((p) => p.kind === "deal_meet_soon").map((p) => p.userId).sort()).toEqual([w.sellerUser, w.buyerUser].sort());
      expect(w.push.sent.find((p) => p.kind === "deal_meet_soon")).toMatchObject({ title: "곧 만나요", body: "30분 뒤 합정에서 에어팟 프로 2세대 거래가 있어요." });
    });

    it("성사됨 알림은 양쪽에, 약속 시각 알림은 약속 시각 작업이 보낸다 (deal.meetNow)", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const funded2 = w.push.sent.filter((p) => p.kind === "deal_funded");
      expect(funded2.map((p) => p.userId).sort()).toEqual([w.sellerUser, w.buyerUser].sort());
      expect(funded2[0]).toMatchObject({ title: "거래가 됐어요", body: formatKstDate(SLOT_MS) + " 합정에서 만나요." });
      expect(w.jobs.enqueued.find((j) => j.name === JOBS.meetNow)?.runAt?.getTime()).toBe(Math.max(T0, SLOT_MS));
      await w.jobs.run(JOBS.meetNow, { dealId: deal.id });
      const now = w.push.sent.filter((p) => p.key.includes(":now:"));
      expect(now.map((p) => p.userId).sort()).toEqual([w.sellerUser, w.buyerUser].sort());
      expect(now[0]).toMatchObject({ title: "만날 시간이에요", body: '건네면 "건넸어", 받으면 "받았어"를 눌러 주세요.' });
    });
  });

  // ------------------------------------------------------------ 떠보기 줄이기, 사진, 키
  describe("한계 가격 떠보기 줄이기 (Q-43 완화), 사진, 키", () => {
    it("열린 매물은 공개 가격과 최저가를 고칠 수 없다 (초안에서는 된다). 다른 칸은 고칠 수 있다", async () => {
      const w = await makeWorld({ open: false });
      const v = await w.market.patchListing(w.sellerUser, w.listing.id, { floor: won(70_000), priceShown: won(96_000), title: "에어팟 프로 (수정)" });
      expect(v.title).toBe("에어팟 프로 (수정)");
      await w.market.open(w.sellErrand);
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { floor: won(60_000) })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { priceShown: won(90_000) })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { body: "설명만 바꿈", area: "망원" })).resolves.toMatchObject({ body: "설명만 바꿈", area: "망원" });
    });

    it("가격은 0보다 크고 상한 안이어야 한다 (최저가 0, 공개 가격 0, 너무 큰 값)", async () => {
      const w = await makeWorld({ open: false });
      const e = await insertErrand(t.db, w.sellerUser, { kind: "sell", status: "awaiting_confirm" });
      const base = { title: "x", body: "", photoIds: [w.photo?.id as string], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "", slots: [], category: "z" };
      await expect(w.market.createListingDraft(w.sellerUser, e, { ...base, floorAokrw: 0n })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.createListingDraft(w.sellerUser, e, { ...base, priceShownAokrw: 0n, floorAokrw: 0n })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.createListingDraft(w.sellerUser, e, { ...base, priceShownAokrw: 10n ** 31n, floorAokrw: 1n })).rejects.toMatchObject({ code: "VALIDATION" });
      const be = await insertErrand(t.db, w.buyerUser, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
      await expect(w.market.createWantDraft(w.buyerUser, be, { summary: "x", conditions: [], ceilingAokrw: 0n, area: "", category: "z" })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.createWantDraft(w.buyerUser, be, { summary: "x", conditions: [], ceilingAokrw: 10n ** 31n, area: "", category: "z" })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { floor: 0n })).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("하루에 새로 만들 수 있는 매물, 구하기 수가 제한된다", async () => {
      const w = await makeWorld({ open: false });
      const user = await insertUser(t.db);
      const photo = await w.market.uploadPhoto(user, jpegWithGps());
      for (let i = 0; i < MAX_DRAFTS_PER_DAY; i += 1) {
        const e = await insertErrand(t.db, user, { kind: "sell", status: "awaiting_confirm" });
        await w.market.createListingDraft(user, e, { title: "t" + String(i), body: "", photoIds: [photo.id], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "", slots: [], category: "lim" });
      }
      const over = await insertErrand(t.db, user, { kind: "sell", status: "awaiting_confirm" });
      await expect(w.market.createListingDraft(user, over, { title: "넘침", body: "", photoIds: [photo.id], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "", slots: [], category: "lim" })).rejects.toMatchObject({ code: "VALIDATION" });
      w.setNow(T0 + 25 * HOUR); // 하루가 지나면 다시 된다
      await expect(w.market.createListingDraft(user, over, { title: "다음 날", body: "", photoIds: [photo.id], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "", slots: [], category: "lim" })).resolves.toBeDefined();
      for (let i = 0; i < MAX_DRAFTS_PER_DAY; i += 1) {
        const e = await insertErrand(t.db, user, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
        await w.market.createWantDraft(user, e, { summary: "w" + String(i), conditions: [], ceilingAokrw: won(10_000), area: "", category: "lim" });
      }
      const wantOver = await insertErrand(t.db, user, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
      await expect(w.market.createWantDraft(user, wantOver, { summary: "넘침", conditions: [], ceilingAokrw: won(10_000), area: "", category: "lim" })).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("한 매물이 하루에 시도하는 거래 수가 제한된다 (안 겹치는 구하기를 여럿 걸어 떠보는 길)", async () => {
      const w = await makeWorld({ highest: 10_000 }); // 안 겹친다
      const category = (await t.pool.query("select category from listings where id = $1", [w.listing.id])).rows[0].category as string;
      for (let i = 0; i < MAX_DEALS_PER_LISTING_PER_DAY + 2; i += 1) {
        const u = await insertUser(t.db);
        const e = await insertErrand(t.db, u, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
        await w.market.createWantDraft(u, e, { summary: "에어팟 프로", conditions: [], ceilingAokrw: won(10_000 + i), area: "합정", category });
        await w.market.open(e);
        await w.market.runMatch();
        // 흥정이 그만둠으로 끝난다 (짝 순간에는 값을 보지 않는다, Y-41)
        const open = (await t.pool.query("select id from deals where listing_id = $1 and status = 'matched'", [w.listing.id])).rows[0] as { id: string } | undefined;
        if (open !== undefined) expect(await w.market.commitHaggle(open.id, "buyer", { kind: "walk", message: "어렵겠어요" }, "buyer:walk")).toBe("walked");
      }
      expect(await dealCount(w)).toBe(MAX_DEALS_PER_LISTING_PER_DAY);
    });

    it("남의 매물은 접힌 거래의 상대에게는 보이지 않는다 (진행 중 거래의 상대만)", async () => {
      const w = await makeWorld({ highest: 10_000 });
      await w.market.runMatch();
      await walkAway(w);
      expect((await w.dealOf()).status).toBe("failed");
      await expect(w.market.getListing(w.buyerUser, w.listing.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("한계 가격을 봉하는 키는 서버 비밀에서 도메인을 나눠 뽑은 값이다 (접두사를 붙인 값이 아니다)", async () => {
      const w = await makeWorld({ open: false });
      const enc = (await t.pool.query("select floor_enc from listings where id = $1", [w.listing.id])).rows[0].floor_enc as string;
      const key = keyedHash(testConfig().phoneEncKey, "market-limit", "seal");
      expect(decryptText(key, enc)).toBe(won(FLOOR_WON).toString());
      expect(() => decryptText("market-limit:" + testConfig().phoneEncKey, enc)).toThrow();
      expect(() => decryptText(testConfig().phoneEncKey, enc)).toThrow();
    });

    it("사진 올리기는 한 시간에 제한이 있고, 올린 지 하루가 지나도 어디에도 안 붙은 사진은 지운다 (붙은 사진은 둔다)", async () => {
      const w = await makeWorld({ open: false });
      const user = await insertUser(t.db);
      const made: Array<{ id: string }> = [];
      for (let i = 0; i < MAX_PHOTOS_PER_HOUR; i += 1) made.push(await w.market.uploadPhoto(user, jpegWithGps(10 + i, 10)));
      await expect(w.market.uploadPhoto(user, jpegWithGps())).rejects.toMatchObject({ code: "MARKET_PHOTO_INVALID" });
      w.setNow(T0 + 2 * HOUR);
      await expect(w.market.uploadPhoto(user, jpegWithGps())).resolves.toBeDefined();
      // 정리: 하루 안에는 지우지 않는다
      expect(await w.market.cleanOrphanPhotos()).toBe(0);
      w.setNow(T0 + ORPHAN_PHOTO_AFTER_MS + 3 * HOUR);
      const before = w.store.objects.size;
      const removed = await w.market.cleanOrphanPhotos();
      expect(removed).toBeGreaterThanOrEqual(MAX_PHOTOS_PER_HOUR);
      expect(w.store.objects.size).toBe(before - removed);
      // 매물에 붙은 사진은 남는다
      expect((await t.pool.query("select count(*)::int as n from market_photos where id = $1", [w.photo?.id])).rows[0].n).toBe(1);
      void made;
    });
  });

  // ------------------------------------------------------------ 연락처 거르기, 용이 말의 한계 가격
  describe("연락처 거르기와 한계 가격 말하기 막기", () => {
    it("매물과 구하기 글에 연락처, 링크, 계좌가 있으면 초안을 받지 않는다 (제목, 설명, 동네, 분류, 조건, 찾는 것)", async () => {
      const w = await makeWorld({ open: false });
      const e = await insertErrand(t.db, w.sellerUser, { kind: "sell", status: "awaiting_confirm" });
      const base = { title: "에어팟", body: "정품", photoIds: [w.photo?.id as string], priceShownAokrw: won(10_000), floorAokrw: won(9_000), area: "합정", slots: [], category: "z" };
      for (const bad of [{ title: "에어팟 010-1234-5678" }, { body: "카톡 yongi123" }, { area: "합정 yongi.shop" }, { category: "공1공 1234 5678" }, { body: "계좌 110-123-456789" }]) {
        await expect(w.market.createListingDraft(w.sellerUser, e, { ...base, ...bad }), JSON.stringify(bad)).rejects.toMatchObject({ code: "VALIDATION" });
      }
      const be = await insertErrand(t.db, w.buyerUser, { kind: "buy", status: "awaiting_confirm", serviceId: "market" });
      const wantBase = { summary: "에어팟", conditions: ["정품"], ceilingAokrw: won(10_000), area: "합정", category: "z" };
      await expect(w.market.createWantDraft(w.buyerUser, be, { ...wantBase, conditions: ["정품", "전번 드릴게요"] })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.createWantDraft(w.buyerUser, be, { ...wantBase, summary: "에어팟 @yongi123" })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.createWantDraft(w.buyerUser, be, wantBase)).resolves.toBeDefined();
    });

    it("고칠 때도 같다 (제목, 설명, 동네). 만날 시각은 날짜 글만", async () => {
      const w = await makeWorld({ open: false });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { body: "ig 로 연락 dm" })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { area: "yongi.shop" })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { slots: ["010-1234-5678"] })).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { slots: ["평일 저녁에 전화 주세요"] })).rejects.toMatchObject({ code: "VALIDATION" });
      for (const bad of ["카톡 yongi123", "2026-12-04T19:00 전번 010-1234-5678", "yongi.shop", "2026-02-30T19:00"]) {
        await expect(w.market.patchListing(w.sellerUser, w.listing.id, { slots: [bad] }), bad).rejects.toMatchObject({ code: "VALIDATION" });
      }
      await expect(w.market.patchListing(w.sellerUser, w.listing.id, { slots: [SLOT, "2026-12-05T10:00:00Z"] })).resolves.toMatchObject({ slots: [SLOT, "2026-12-05T10:00:00Z"] });
    });

    it("용이 말에 자기 쪽 한계 가격이 그대로 나오면 가린다 (판매자의 최저가, 구매자의 최고가, 여러 꼴). 다른 금액과 일반 말은 그대로", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      const thread = await w.peer.threadByRef("market", id);
      for (const leak of ["최저가는 81,234원이에요", "81234원까지 가능해요", "8만1천2백34원이요", "팔만 천이백삼십사 원이에요"]) {
        expect(await w.market.answer(id, leak), leak).toEqual({ text: "[가려짐]", filtered: true });
      }
      for (const leak of ["91,357원까지 생각해요", "9만 1357원", "구만 천삼백오십칠 원"]) {
        expect(await w.market.ask(id, leak), leak).toEqual({ text: "[가려짐]", filtered: true });
      }
      // 자기 쪽 값만 본다: 판매자 말에 구매자 최고가와 같은 숫자가 나와도, 구매자 말에 판매자 최저가와 같은 숫자가 나와도 가리지 않는다 (가리면 상대 값을 알아내는 탐침이 된다)
      expect((await w.market.answer(id, "91,357원이요")).filtered).toBe(false);
      expect((await w.market.ask(id, "81,234원이면 사요")).filtered).toBe(false);
      // 일반 말, 공개 가격, 비슷한 금액은 그대로
      expect(await w.market.answer(id, "공개 가격은 95,000원이에요")).toEqual({ text: "공개 가격은 95,000원이에요", filtered: false });
      expect(await w.market.ask(id, "8만원에 안 될까요?")).toEqual({ text: "8만원에 안 될까요?", filtered: false });
      const stored = (await t.pool.query("select text from peer_lines where thread_id = $1", [thread?.id])).rows.map((r) => r.text as string).join("\n");
      expect(stored).not.toContain("최저가는 81,234");
      expect(stored).not.toContain("81234원까지");
      expect(stored).not.toContain("9만 1357");
      expect(stored).not.toContain("팔만");
    });
  });

  // ------------------------------------------------------------ 판매자 용이가 판매자에게 묻기
  describe("판매자 용이의 물음 (askOwner, relayOwnerAnswer)", () => {
    const say = (w: World) => {
      const said: { userId: string; event: { type: string; text?: string; errandId?: string } }[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: (typeof said)[number]) => said.push(e));
      return said;
    };
    const lines = async (w: World, id: string): Promise<string[]> => {
      const thread = await w.peer.threadByRef("market", id);
      return (await t.pool.query("select text from peer_lines where thread_id = $1 order by id", [thread?.id])).rows.map((r) => r.text as string);
    };
    let keySeq = 0;
    /** 답 잇기 (답을 보낸 말의 clientMessageId는 호출마다 새 값, 같은 키 재시도는 key를 직접 준다) */
    const relay = (w: World, userId: string, q: string, text: string, key = "key-" + ++keySeq) => w.market.relayOwnerAnswer(userId, q, text, key);
    /** 거래에 열려 있는 물음의 questionId (거래 id + 열린 때) */
    const qid = async (_w: World, id: string): Promise<string> => {
      const at = (await t.pool.query("select owner_question_at from deals where id = $1", [id])).rows[0]?.owner_question_at as Date;
      return ownerQuestionId(id, at.getTime());
    };

    it("물음을 열면 판매자에게 푸시(물음 글은 여기에만)와 판매 심부름에 묶인 용이 말풍선(고정 글과 매물 제목뿐)이 가고, 한 거래에 열린 물음은 하나다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      const said = say(w);
      expect(await w.market.askOwner(id, "배터리 효율이  몇 퍼센트인가요?\n")).toBe("asked");
      expect(await w.market.ownerQuestionOf(id)).toBe("배터리 효율이 몇 퍼센트인가요?");
      const pushes = w.push.sent.filter((p) => p.kind === "market_question");
      expect(pushes).toHaveLength(1);
      expect(pushes[0]).toMatchObject({ userId: w.sellerUser, title: "용이가 물어봐요", deepLink: "yongi://errands/" + w.sellErrand });
      expect(pushes[0]?.body).toContain("배터리 효율이 몇 퍼센트인가요?");
      const bubbles = said.filter((e) => e.event.type === "say" && e.userId === w.sellerUser);
      expect(bubbles).toHaveLength(1);
      expect(bubbles[0]?.event).toMatchObject({ errandId: w.sellErrand });
      // 말풍선은 대화 기록으로 저장되어 모델 입력에 되돌아간다: 구매자 쪽 글(물음)은 없고 고정 글과 판매자 자기 매물 제목뿐
      expect(bubbles[0]?.event.text).toMatch(/^에어팟 프로 2세대 거래에서 .+ 물어본 게 있어용\. 답해 주면 전할게용\.$/);
      expect(bubbles[0]?.event.text).not.toContain("배터리");
      // 그 다음에 인용 카드 (원문, 거르기를 거친 글). 말풍선이 먼저다
      const sellerEvents = said.filter((e) => e.userId === w.sellerUser && (e.event.type === "say" || e.event.type === "peer_question")).map((e) => e.event.type);
      expect(sellerEvents).toEqual(["say", "peer_question"]);
      const quote = said.find((e) => e.event.type === "peer_question")?.event as unknown as { questionId: string; peerName: string; peerSpecies: string; itemTitle: string; text: string };
      expect(quote).toMatchObject({ questionId: await qid(w, id), itemTitle: "에어팟 프로 2세대", text: "배터리 효율이 몇 퍼센트인가요?" });
      expect(bubbles[0]?.event.text).toContain(quote.peerName);
      // 다시 물어도 새로 열지 않는다
      expect(await w.market.askOwner(id, "다른 질문")).toBe("already_open");
      expect(w.push.sent.filter((p) => p.kind === "market_question")).toHaveLength(1);
      expect(said.filter((e) => e.event.type === "say" && e.userId === w.sellerUser)).toHaveLength(1);
      expect(await w.market.ownerQuestionOf(id)).toBe("배터리 효율이 몇 퍼센트인가요?");
    });

    it("물음 상태 (DR-105): 열려 있으면 open, 답한 말이 있으면 answered, 24시간이 지나거나 다른 물음으로 바뀌었거나 거래가 끝났으면 closed", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "박스도 있나요?");
      const q = await qid(w, id);
      expect(await w.market.ownerQuestionStatus(q, false)).toBe("open");
      expect(await w.market.ownerQuestionStatus(q, true)).toBe("answered");
      expect(await w.market.ownerQuestionStatus("not-a-question-id", false)).toBe("closed");
      // 24시간이 지나면 닫힘
      w.setNow(T0 + OWNER_QUESTION_TTL_MS + 1000);
      expect(await w.market.ownerQuestionStatus(q, false)).toBe("closed");
      // 새 물음이 열리면 옛 물음은 닫힘, 새 물음은 open
      expect(await w.market.askOwner(id, "충전기도 있나요?")).toBe("asked");
      const q2 = await qid(w, id);
      expect(q2).not.toBe(q);
      expect(await w.market.ownerQuestionStatus(q, false)).toBe("closed");
      expect(await w.market.ownerQuestionStatus(q2, false)).toBe("open");
      // 판매자가 답하면(물음이 지워짐) 답한 말이 없는 쪽에서는 closed, 있는 쪽에서는 answered
      expect((await relay(w, w.sellerUser, q2, "네 있어요")).status).toBe("written");
      expect(await w.market.ownerQuestionStatus(q2, false)).toBe("closed");
      expect(await w.market.ownerQuestionStatus(q2, true)).toBe("answered");
    });

    it("물음 글이 거르기에 걸리거나(연락처) 가격, 한계, 연락처를 묻는 글이면 열지 않는다 (unavailable). 용량 같은 숫자 질문은 연다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      for (const bad of ["전화번호 010-1234-5678 알려 주세요", "더 깎아 주나요?", "최저가가 얼마예요?", "8만 원에 안 될까요?", "카톡 아이디 알려 주세요"]) {
        expect(await w.market.askOwner(id, bad), bad).toBe("unavailable");
      }
      expect(await w.market.ownerQuestionOf(id)).toBeUndefined();
      expect(w.push.sent.filter((p) => p.kind === "market_question")).toHaveLength(0);
      expect(await w.market.askOwner(id, "256GB 모델인가요? 얼마나 쓰셨어요?")).toBe("asked");
    });

    it("판매자가 답하면 그 답이 이야기에 거르기를 거쳐 적히고 (구매자 용이 차례가 열린다) 물음이 닫힌다. 같은 답이 두 번 가지 않고, 남의 거래에는 못 쓴다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "박스도 있나요?");
      const q = await qid(w, id);
      const turnsBefore = w.turns.length;
      expect(await relay(w, w.buyerUser, q, "있어요")).toEqual({ status: "unknown" });
      expect(await relay(w, w.sellerUser, q, "네, 박스 있어요")).toEqual({ status: "written", text: "네, 박스 있어요", filtered: false });
      expect((await lines(w, id)).at(-1)).toBe("네, 박스 있어요");
      expect(w.turns.length).toBe(turnsBefore + 1);
      expect(w.turns.at(-1)).toMatchObject({ refId: id, toErrandId: w.buyErrand });
      expect(await w.market.ownerQuestionOf(id)).toBeUndefined();
      expect(await relay(w, w.sellerUser, q, "네, 박스 있어요")).toEqual({ status: "none" });
      expect((await lines(w, id)).filter((l) => l === "네, 박스 있어요")).toHaveLength(1);
      // 닫힌 뒤에는 새 물음을 다시 열 수 있다 (푸시 중복 키가 겹치지 않는다)
      w.setNow(w.now() + 1000);
      expect(await w.market.askOwner(id, "충전기는요?")).toBe("asked");
      expect(w.push.sent.filter((p) => p.kind === "market_question")).toHaveLength(2);
    });

    it("답 잇기는 물음의 questionId가 맞을 때만: 그 사이 새 물음이 열렸으면 QUESTION_CHANGED(changed)이고 아무것도 적지 않고 새 물음을 닫지 않는다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "박스도 있나요?");
      const q1 = await qid(w, id);
      // Q1이 답으로 닫히고 새 Q2가 열린 뒤 (모델은 아직 Q1의 questionId를 갖고 있다)
      w.setNow(w.now() + 5000);
      expect(await relay(w, w.sellerUser, q1, "네")).toMatchObject({ status: "written" });
      expect(await w.market.askOwner(id, "충전기는요?")).toBe("asked");
      const linesBefore = (await lines(w, id)).length;
      expect(await relay(w, w.sellerUser, q1, "네, 있어요")).toEqual({ status: "changed" });
      expect((await lines(w, id)).length).toBe(linesBefore);
      expect(await w.market.ownerQuestionOf(id)).toBe("충전기는요?");
      // 새 물음의 id로는 전해진다
      expect(await relay(w, w.sellerUser, await qid(w, id), "충전기 있어요")).toMatchObject({ status: "written" });
      expect(await w.market.ownerQuestionOf(id)).toBeUndefined();
    });

    it("없는 거래, 남의 거래, 모양이 틀린 questionId는 unknown (있는지 알리지 않는다). 아무것도 닫지 않는다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "박스도 있나요?");
      const q = await qid(w, id);
      expect(await relay(w, w.buyerUser, q, "있어요")).toEqual({ status: "unknown" });
      expect(await relay(w, w.sellerUser, "nope", "있어요")).toEqual({ status: "unknown" });
      expect(await relay(w, w.sellerUser, ownerQuestionId("00000000-0000-0000-0000-000000000000", 1), "있어요")).toEqual({ status: "unknown" });
      expect(await w.market.ownerQuestionOf(id)).toBe("박스도 있나요?");
    });

    it("UUID 모양이 아닌 거래 id(\"abc.1\")는 던지지 않고 unknown이다", async () => {
      const w = await talking();
      expect(await relay(w, w.sellerUser, "abc.1", "네")).toEqual({ status: "unknown" });
      expect(await relay(w, w.sellerUser, "not-a-uuid-at-all-0000000000000000000.123", "네")).toEqual({ status: "unknown" });
    });

    it("같은 키(clientMessageId)로 다시 오면 다시 전하지 않고 already다. 닫힌 뒤 다른 키는 none, 새 물음이 열려도 옛 키는 already가 아니다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "박스도 있나요?");
      const q = await qid(w, id);
      expect(await relay(w, w.sellerUser, q, "네", "same")).toMatchObject({ status: "written" });
      const linesAfter = (await lines(w, id)).length;
      expect(await relay(w, w.sellerUser, q, "네", "same")).toEqual({ status: "already" });
      expect((await lines(w, id)).length).toBe(linesAfter);
      expect(await relay(w, w.sellerUser, q, "네", "other")).toEqual({ status: "none" });
      // 새 물음이 열리면 키를 비운다
      w.setNow(w.now() + 1000);
      await w.market.askOwner(id, "충전기는요?");
      expect(await relay(w, w.sellerUser, q, "네", "same")).toEqual({ status: "changed" });
    });

    it("답에 판매자의 최저가나 연락처가 나오면 가려서 적는다 (한계 가격 말하기 막기가 그대로)", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "상태는요?");
      expect(await relay(w, w.sellerUser, await qid(w, id), "최저가는 81,234원이에요")).toEqual({ status: "written", text: "[가려짐]", filtered: true });
      w.setNow(w.now() + 1000);
      await w.market.askOwner(id, "흠집은요?");
      expect(await relay(w, w.sellerUser, await qid(w, id), "010-1234-5678로 연락 주세요")).toMatchObject({ status: "written", filtered: true });
      const stored = (await lines(w, id)).join("\n");
      expect(stored).not.toContain("81,234");
      expect(stored).not.toContain("010-1234");
    });

    it("24시간 지난 물음은 닫힌 것으로 본다 (모델에 알리지 않고 새 물음을 열 수 있다). 막기가 걸린 거래의 물음은 알리지 않는다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.askOwner(id, "박스도 있나요?");
      const q = await qid(w, id);
      w.setNow(w.now() + 24 * HOUR + 1000);
      expect(await w.market.ownerQuestionOf(id)).toBeUndefined();
      expect(await relay(w, w.sellerUser, q, "네")).toEqual({ status: "none" });
      expect(await w.market.askOwner(id, "충전기는요?")).toBe("asked");
      expect(await w.market.ownerQuestionOf(id)).toBe("충전기는요?");
    });

    it("끝난 거래에는 물음을 열지 않는다. 개발 데모 판매자는 사람이 없어서 묻지도, 답을 지어내지도 않는다 (물음도 푸시도 말풍선도 없다)", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await t.pool.query("update deals set status = 'failed' where id = $1", [id]);
      expect(await w.market.askOwner(id, "상태는요?")).toBe("unavailable");
      expect(await w.market.ownerQuestionOf(id)).toBeUndefined();

      const demo = await talking();
      const demoId = (await demo.dealOf()).id;
      const demoSeller = DEMO_SELLER_IDS[0] as string;
      await insertUser(t.db, { id: demoSeller });
      await t.pool.query("update errands set user_id = $1 where id = $2", [demoSeller, demo.sellErrand]);
      const said = say(demo);
      expect(await demo.market.askOwner(demoId, "상태는요?")).toBe("unavailable");
      expect(await demo.market.ownerQuestionOf(demoId)).toBeUndefined();
      expect(demo.push.sent.filter((p) => p.kind === "market_question")).toHaveLength(0);
      expect(said.filter((e) => e.event.type === "say")).toHaveLength(0);
    });

    it("확인 중 줄은 구매자 차례를 열지 않는다 (answer의 turn: false). 판매자의 답만 연다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      const before = w.turns.length;
      await w.market.answer(id, "판매자에게 확인해 볼게요", { turn: false });
      expect(w.turns.length).toBe(before);
      await w.market.answer(id, "네");
      expect(w.turns.length).toBe(before + 1);
    });
  });

  // ------------------------------------------------------------ 체인이 원본 (맞추기)
  // ------------------------------------------------------------ 흥정 (Y-41)
  describe("용이끼리 흥정 (Y-41)", () => {
    const offer = (n: number, message = "이 값이요") => ({ kind: "offer" as const, priceAokrw: won(n), message });
    const rows = async (dealId: string) => (await t.pool.query("select side, kind, price::text as price from deal_offers where deal_id = $1 order by id", [dealId])).rows as { side: string; kind: string; price: string | null }[];
    const texts = async (w: World, dealId: string): Promise<string[]> => {
      const thread = await w.peer.threadByRef("market", dealId);
      return (await w.peer.lines(thread?.id as string, w.buyErrand)).map((l) => l.text);
    };

    it("한계 밖 제시는 서버가 거절한다: 판매자는 최저가 밑과 공개 가격 위, 구매자는 최고가 위와 공개 가격 위, 0원. 거절 글에 한계 값이 없고 아무것도 적히지 않는다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      const cases: [Parameters<MarketService["checkHaggle"]>[1], number, string][] = [
        ["seller", FLOOR_WON - 1, "BELOW_FLOOR"],
        ["seller", SHOWN_WON + 1, "ABOVE_PUBLIC_PRICE"],
        ["buyer", CEILING_WON + 1, "ABOVE_CEILING"],
        ["buyer", SHOWN_WON + 1, "ABOVE_PUBLIC_PRICE"],
        ["buyer", 0, "BAD_PRICE"],
      ];
      for (const [side, price, error] of cases) {
        const check = await w.market.checkHaggle(id, side, offer(price));
        expect(check, side + " " + String(price)).toMatchObject({ ok: false, error });
        expect(dump(check)).not.toMatch(new RegExp(String(FLOOR_WON) + "|" + String(CEILING_WON) + "|81,234|91,357"));
        expect(await w.market.commitHaggle(id, side, offer(price), side + ":" + String(price))).toBe("rejected");
      }
      expect(await rows(id)).toEqual([]);
      expect(await texts(w, id)).toEqual([]);
      // 한계 값 그대로는 된다 (경계)
      expect(await w.market.checkHaggle(id, "seller", offer(FLOOR_WON))).toEqual({ ok: true });
      expect(await w.market.checkHaggle(id, "buyer", offer(CEILING_WON))).toEqual({ ok: true });
    });

    it("받아들임은 상대의 마지막 제시가 있어야 한다 (내 제시만으로는 안 된다). 받아들이면 그 값으로 성사, 다시 검사한다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      expect(await w.market.checkHaggle(id, "seller", { kind: "accept", message: "좋아요" })).toMatchObject({ ok: false, error: "NO_STANDING_OFFER" });
      expect(await w.market.commitHaggle(id, "seller", { kind: "accept", message: "좋아요" }, "seller:x")).toBe("rejected");
      expect(await w.market.commitHaggle(id, "seller", offer(93_000), "seller:1")).toBe("offered");
      expect(await w.market.checkHaggle(id, "seller", { kind: "accept", message: "좋아요" })).toMatchObject({ ok: false, error: "NO_STANDING_OFFER" }); // 내 값은 받아들일 수 없다
      // 판매자 값이 구매자 최고가 위면 구매자는 받아들일 수 없다 (한계 값은 알리지 않는다)
      const check = await w.market.checkHaggle(id, "buyer", { kind: "accept", message: "좋아요" });
      expect(check).toMatchObject({ ok: false, error: "CANNOT_ACCEPT" });
      expect(dump(check)).not.toContain(String(CEILING_WON));
      expect(await w.market.commitHaggle(id, "seller", offer(88_000), "seller:2")).toBe("offered");
      expect(await w.market.commitHaggle(id, "buyer", { kind: "accept", message: "그 값에 할게요" }, "buyer:3")).toBe("agreed");
      const deal = await w.dealOf();
      expect(deal.status).toBe("proposed");
      expect(deal.price).toBe(won(88_000));
      expect(await rows(id)).toEqual([
        { side: "seller", kind: "offer", price: won(93_000).toString() },
        { side: "seller", kind: "offer", price: won(88_000).toString() },
        { side: "buyer", kind: "accept", price: won(88_000).toString() },
      ]);
      expect((await texts(w, id)).slice(-2)).toEqual(["그 값에 할게요", "별용이가 " + formatWon(won(88_000)) + "을 받아들였어요"]);
      // 끝난 뒤의 흥정은 받지 않는다
      expect(await w.market.commitHaggle(id, "seller", offer(90_000), "seller:late")).toBe("rejected");
    });

    it("엇갈린 제시(구매자가 판매자 값 이상을 부름)는 판매자 값으로 받아들인 것으로 본다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      expect(await w.market.commitHaggle(id, "seller", offer(85_000), "seller:1")).toBe("offered");
      expect(await w.market.checkHaggle(id, "buyer", offer(86_000))).toEqual({ ok: true, settlesAt: won(85_000) });
      expect(await w.market.commitHaggle(id, "buyer", offer(86_000), "buyer:2")).toBe("agreed");
      expect((await w.dealOf()).price).toBe(won(85_000));
    });

    it("같은 차례 키로 다시 적으면 한 번만 적힌다 (duplicate). 받아들임, 그만둠은 거래에 하나뿐이다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      expect(await w.market.commitHaggle(id, "buyer", offer(80_000), "buyer:start")).toBe("offered");
      expect(await w.market.commitHaggle(id, "buyer", offer(80_000), "buyer:start")).toBe("duplicate");
      expect((await rows(id)).length).toBe(1);
      expect((await texts(w, id)).length).toBe(1);
      // 받아들임과 그만둠이 동시에 와도 하나만 이긴다
      const [a, b] = await Promise.all([w.market.commitHaggle(id, "seller", { kind: "accept", message: "좋아요" }, "seller:a"), w.market.commitHaggle(id, "seller", { kind: "walk", message: "그만할게요" }, "seller:b")]);
      expect([a, b].filter((x) => x === "agreed" || x === "walked")).toHaveLength(1);
      expect((await rows(id)).filter((r) => r.kind !== "offer")).toHaveLength(1);
    });

    it("그만두면 가격이 안 맞았어요로 접힌다. 아무 일 없이 끝난 차례(haggleFallback)도 같다", async () => {
      const w = await talking();
      await walkAway(w, "seller");
      expect((await w.dealOf()).failReason).toBe("price");
      const w2 = await talking();
      await w2.market.haggleFallback((await w2.dealOf()).id, "buyer");
      expect((await w2.dealOf())).toMatchObject({ status: "failed", failReason: "price" });
      expect(await texts(w2, (await w2.dealOf()).id)).toEqual(["별용이가 흥정을 그만뒀어요. 가격이 안 맞았어요"]);
    });

    it("제시 줄은 한계 값 그대로여도 가리지 않는다. 다른 값을 부르며 말로 한계를 흘리면 말 부분만 가리고 값은 남긴다. 그냥 말(답, 질문)은 그대로 가린다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      expect(await w.market.commitHaggle(id, "seller", offer(FLOOR_WON, "81,234원 아래로는 어려워요"), "seller:1")).toBe("offered");
      expect(await w.market.commitHaggle(id, "buyer", offer(80_000, "제 최고가는 91,357원이지만 이 값이면 좋겠어요"), "buyer:2")).toBe("offered");
      expect(await w.market.answer(id, "최저가는 81,234원이에요", { turn: false })).toEqual({ text: "[가려짐]", filtered: true });
      expect(await texts(w, id)).toEqual(["81,234원 아래로는 어려워요", "[가려짐]", "[가려짐]"]);
    });

    it("차례: 아무 줄도 없으면 구매자만 시작한다. 내가 마지막에 말했으면 내 차례가 아니다. 상대가 말하면 그 줄로 차례 키를 만든다. 한 번에 한 차례만 잡힌다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      expect(await w.market.beginHaggleTurn(id, "seller")).toBeUndefined();
      const first = await w.market.beginHaggleTurn(id, "buyer");
      expect(first?.turnKey).toBe("buyer:start");
      // 차례가 돌고 있는 동안에는 어느 쪽 차례도 잡히지 않는다 (같은 사건이 두 번 와도, 다른 길이 차례를 열어도)
      expect(await w.market.beginHaggleTurn(id, "buyer")).toBeUndefined();
      await w.market.ask(id, "정품인가요?", { turn: false });
      expect(await w.market.beginHaggleTurn(id, "seller")).toBeUndefined();
      await w.market.endHaggleTurn(id, first?.token as string, true);
      expect((await w.dealOf()).turnOwner).toBeNull();
      expect(await w.market.beginHaggleTurn(id, "buyer")).toBeUndefined();
      const second = await w.market.beginHaggleTurn(id, "seller");
      expect(second?.turnKey).toMatch(/^seller:[0-9a-f-]{36}$/);
      // 남의 표로는 놓지 못한다 (죽은 것으로 보고 가져간 차례를 늦게 끝난 옛 차례가 놓지 않게)
      await w.market.endHaggleTurn(id, first?.token as string);
      expect((await w.dealOf()).turnOwner).toBe(second?.token);
      await w.market.endHaggleTurn(id, second?.token as string);
      // 차례 넘기기는 상대 쪽 심부름으로 사건을 낸다
      await w.market.passTurn(id, "buyer");
      expect(w.turns.at(-1)?.toErrandId).toBe(w.sellErrand);
    });

    it("40줄 안전망: 이야기가 40줄에 닿으면 다음 차례를 열지 않고 가격이 안 맞았어요로 접는다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      for (let i = 0; i < HAGGLE_MAX_LINES / 2 - 1; i += 1) {
        await w.market.ask(id, "질문 " + String(i), { turn: false });
        await w.market.answer(id, "답 " + String(i), { turn: false });
      }
      await w.market.ask(id, "하나 더", { turn: false });
      const turn = await w.market.beginHaggleTurn(id, "seller"); // 39줄: 아직
      expect(turn?.turnKey).toMatch(/^seller:/);
      await w.market.answer(id, "마지막 답", { turn: false });
      await w.market.endHaggleTurn(id, turn?.token as string, true);
      expect(await w.market.beginHaggleTurn(id, "buyer")).toBeUndefined(); // 40줄
      expect(await w.dealOf()).toMatchObject({ status: "failed", failReason: "price" });
      expect(await w.dealOf()).toMatchObject({ status: "failed", failReason: "price" });
    });

    it("흥정 사실은 그 쪽 한계 가격 하나와 서로의 마지막 제시가만 준다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      await w.market.commitHaggle(id, "buyer", offer(80_000), "buyer:1");
      expect(await w.market.haggleFacts(id, "seller")).toEqual({ limitAokrw: won(FLOOR_WON), priceShownAokrw: won(SHOWN_WON), theirsAokrw: won(80_000) });
      expect(await w.market.haggleFacts(id, "buyer")).toEqual({ limitAokrw: won(CEILING_WON), priceShownAokrw: won(SHOWN_WON), mineAokrw: won(80_000) });
      // 거래 보기(앱 응답)에는 한계 가격도 흥정 값 기록도 따로 없다 (줄 글뿐)
      const view = dump(await w.market.getDeal(w.buyerUser, id));
      expect(view).not.toMatch(new RegExp(String(FLOOR_WON) + "|" + String(CEILING_WON)));
    });

    it("닫힌 거래(접힘, 성사 뒤)에는 어떤 용이 차례도 돌지 않고 어떤 용이 줄도 적히지 않는다", async () => {
      for (const close of ["failed", "proposed"] as const) {
        const w = await talking();
        const id = (await w.dealOf()).id;
        await w.market.ask(id, "정품인가요?", { turn: false });
        if (close === "failed") await walkAway(w, "seller");
        else await haggleAgree(w);
        const before = await texts(w, id);
        const turns = w.turns.length;
        expect(await w.market.beginHaggleTurn(id, "buyer"), close).toBeUndefined();
        expect(await w.market.beginHaggleTurn(id, "seller"), close).toBeUndefined();
        expect(await w.market.ask(id, "늦은 질문", { turn: false })).toEqual({ text: "", filtered: false });
        expect(await w.market.answer(id, "그건 확인하지 못했어요")).toEqual({ text: "", filtered: false });
        expect(await w.market.commitHaggle(id, "buyer", offer(80_000), "buyer:late")).toBe("rejected");
        expect(await w.market.askOwner(id, "배터리는요?")).toBe("unavailable");
        await w.market.passTurn(id, "buyer");
        expect(w.turns.length, close).toBe(turns);
        expect(await texts(w, id), close).toEqual(before);
      }
    });

    it("경합: 줄을 적는 순간 거래가 접히는 중이면(행 잠금) 접힌 뒤의 값을 보고 적지 않는다", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      const client = await t.pool.connect();
      try {
        await client.query("begin");
        await client.query("update deals set status = 'failed', fail_reason = 'price' where id = $1", [id]);
        const late = w.market.answer(id, "그건 확인하지 못했어요", { turn: false }); // 적기 직전 검사는 지났고 적는 문장이 잠금을 기다린다
        await new Promise((r) => setTimeout(r, 150));
        await client.query("commit");
        expect(await late).toEqual({ text: "", filtered: false });
      } finally {
        client.release();
      }
      expect(await texts(w, id)).toEqual([]);
    });

    describe("멈추지 않기: 흥정 정리 작업, 차례 하나, 모델 오류, 내리기 (Y-41 리뷰)", () => {
      const MIN = 60_000;
      const turnsOf = (w: World, id: string) => w.turns.filter((e) => e.refId === id);

      it("재시작으로 차례 사건을 잃어도 정리 작업이 차례인 쪽에 다시 연다. 돌고 있는 차례는 기다리고, 오래 잡힌 죽은 차례는 가져간다", async () => {
        const w = await talking();
        const id = (await w.dealOf()).id;
        await w.market.ask(id, "정품인가요?", { turn: false });
        const before = turnsOf(w, id).length;
        w.setNow(T0 + MIN);
        await w.market.runHaggleSweep();
        expect(turnsOf(w, id).length).toBe(before); // 아직 3분이 안 됐다
        w.setNow(T0 + HAGGLE_IDLE_MS + MIN);
        await w.market.runHaggleSweep();
        expect(turnsOf(w, id).length).toBe(before + 1);
        expect(turnsOf(w, id).at(-1)?.toErrandId).toBe(w.sellErrand); // 마지막 줄이 구매자 것: 판매자 차례
        // 판매자 차례가 돌다 죽었다 (놓지 못했다): 잡힌 지 5분 안에는 기다린다
        const start = T0 + HAGGLE_IDLE_MS + MIN;
        const dead = await w.market.beginHaggleTurn(id, "seller");
        expect(dead).toBeDefined();
        w.setNow(start + 2 * MIN);
        await w.market.runHaggleSweep();
        expect(turnsOf(w, id).length).toBe(before + 1);
        expect(await w.market.beginHaggleTurn(id, "seller")).toBeUndefined();
        w.setNow(start + HAGGLE_TURN_STALE_MS + MIN);
        await w.market.runHaggleSweep();
        expect(turnsOf(w, id).length).toBe(before + 2);
        const again = await w.market.beginHaggleTurn(id, "seller");
        expect(again?.turnKey).toBe(dead?.turnKey); // 같은 상대 줄에 답하는 같은 차례 키: 값은 한 번만 적힌다
        expect((await w.dealOf()).status).toBe("matched");
      });

      it("받아들임을 적고 죽었으면 정리 작업이 그 값으로 성사 제안을 낸다 (여러 번 돌아도 한 번). 그만둠을 적고 죽었으면 접는다", async () => {
        const w = await talking();
        const id = (await w.dealOf()).id;
        expect(await w.repo.insertOffer({ id: "01900000-0000-7000-8000-000000000001", dealId: id, side: "seller", kind: "accept", price: won(AGREED_WON), turnKey: "seller:x", createdAt: new Date(T0) })).toBe(true);
        await w.market.runHaggleSweep();
        await w.market.runHaggleSweep();
        expect(await w.dealOf()).toMatchObject({ status: "proposed", price: won(AGREED_WON) });
        expect(w.push.sent.filter((p) => p.userId === w.sellerUser && p.kind === "deal_confirm")).toHaveLength(1);
        const w2 = await talking();
        const id2 = (await w2.dealOf()).id;
        expect(await w2.repo.insertOffer({ id: "01900000-0000-7000-8000-000000000002", dealId: id2, side: "buyer", kind: "walk", price: null, turnKey: "buyer:x", createdAt: new Date(T0) })).toBe(true);
        await w2.market.runHaggleSweep();
        expect(await w2.dealOf()).toMatchObject({ status: "failed", failReason: "price" });
      });

      it("deal_offers 검사: 제시와 받아들임에는 0보다 큰 값이 있어야 하고, 쪽과 종류는 정한 값만", async () => {
        const w = await talking();
        const id = (await w.dealOf()).id;
        const bad = [
          { side: "seller", kind: "offer", price: null },
          { side: "seller", kind: "accept", price: null },
          { side: "seller", kind: "offer", price: 0n },
          { side: "admin", kind: "offer", price: won(1) },
          { side: "seller", kind: "maybe", price: won(1) },
        ];
        for (const [i, row] of bad.entries()) {
          await expect(w.repo.insertOffer({ id: "01900000-0000-7000-8000-00000000010" + String(i), dealId: id, ...row, turnKey: "k" + String(i), createdAt: new Date(T0) }), JSON.stringify({ ...row, price: String(row.price) })).rejects.toThrow();
        }
      });

      it("막기가 걸린 흥정은 정리 작업이나 차례 넘기기에서 조용히 접힌다: 시스템 줄과 실패 푸시 없이", async () => {
        for (const via of ["sweep", "pass"] as const) {
          const w = await talking();
          const id = (await w.dealOf()).id;
          await w.market.ask(id, "정품인가요?", { turn: false });
          await w.peer.block(w.buyerUser, w.sellerUser);
          if (via === "sweep") await w.market.runHaggleSweep();
          else await w.market.passTurn(id, "buyer");
          expect(await w.dealOf(), via).toMatchObject({ status: "failed", failReason: "expired" });
          const thread = await w.peer.threadByRef("market", id);
          expect((await w.peer.lines(thread?.id as string, w.sellErrand)).filter((l) => l.from === "system"), via).toEqual([]);
          expect(w.push.sent.filter((p) => p.kind === "deal_failed" && [w.sellerUser, w.buyerUser].includes(p.userId)), via).toEqual([]);
          expect((await w.state(w.sellErrand))?.status, via).not.toBe("failed");
        }
      });

      it("흥정 중 판매자의 답: 돌고 있는 차례가 있으면 차례를 더 열지 않고(이야기가 갈라지지 않게), 없으면 구매자 차례를 한 번 연다", async () => {
        const w = await talking();
        const id = (await w.dealOf()).id;
        await w.market.ask(id, "배터리는요?", { turn: false });
        expect(await w.market.askOwner(id, "배터리 효율은요?")).toBe("asked");
        const at1 = (await w.dealOf()).ownerQuestionAt?.getTime() as number;
        const running = await w.market.beginHaggleTurn(id, "seller");
        expect(running).toBeDefined();
        const before = turnsOf(w, id).length;
        expect(await w.market.relayOwnerAnswer(w.sellerUser, ownerQuestionId(id, at1), "90%예요", "k1")).toMatchObject({ status: "written", text: "90%예요" });
        expect(turnsOf(w, id).length).toBe(before);
        await w.market.endHaggleTurn(id, running?.token as string, true);
        w.setNow(T0 + MIN);
        expect(await w.market.askOwner(id, "충전 횟수는요?")).toBe("asked");
        const at2 = (await w.dealOf()).ownerQuestionAt?.getTime() as number;
        expect(await w.market.relayOwnerAnswer(w.sellerUser, ownerQuestionId(id, at2), "300번쯤이에요", "k2")).toMatchObject({ status: "written" });
        expect(turnsOf(w, id).length).toBe(before + 1);
        expect(turnsOf(w, id).at(-1)?.toErrandId).toBe(w.buyErrand);
      });

      it("판매자의 답을 적으려는 사이 거래가 닫혔으면 none (적히지 않았다)", async () => {
        const w = await talking();
        const id = (await w.dealOf()).id;
        expect(await w.market.askOwner(id, "배터리 효율은요?")).toBe("asked");
        const at = (await w.dealOf()).ownerQuestionAt?.getTime() as number;
        const real = w.market.answer.bind(w.market);
        const spy = vi.spyOn(w.market, "answer").mockImplementation(async (dealId, text, options) => {
          await t.pool.query("update deals set status = 'failed', fail_reason = 'price' where id = $1", [dealId]);
          return await real(dealId, text, options);
        });
        try {
          expect(await w.market.relayOwnerAnswer(w.sellerUser, ownerQuestionId(id, at), "90%예요", "k1")).toEqual({ status: "none" });
        } finally {
          spy.mockRestore();
        }
      });

      it("모델 오류는 접지 않는다: 차례를 놓고 matched로 두면 정리 작업이 같은 쪽 차례를 다시 연다. 잇달아 3번이면 값과 무관한 이유(기한이 지났어요)로 접는다", async () => {
        const w = await talking();
        const id = (await w.dealOf()).id;
        let now = T0;
        for (let i = 1; i <= HAGGLE_MAX_ERRORS; i += 1) {
          const turn = await w.market.beginHaggleTurn(id, "buyer");
          expect(turn, "차례 " + String(i)).toBeDefined();
          await w.market.haggleError(id, turn?.token as string);
          const deal = await w.dealOf();
          if (i < HAGGLE_MAX_ERRORS) {
            expect(deal).toMatchObject({ status: "matched", haggleErrors: i, turnOwner: null });
            const before = turnsOf(w, id).length;
            now += HAGGLE_IDLE_MS + MIN;
            w.setNow(now);
            await w.market.runHaggleSweep();
            expect(turnsOf(w, id).length).toBe(before + 1);
            expect(turnsOf(w, id).at(-1)?.toErrandId).toBe(w.buyErrand);
          } else {
            expect(deal).toMatchObject({ status: "failed", failReason: "expired" });
          }
        }
        expect(await texts(w, id)).toEqual(["기한이 지났어요"]);
        // 말이나 값을 남긴 차례는 오류 횟수를 0으로 되돌린다
        const w2 = await talking();
        const id2 = (await w2.dealOf()).id;
        const t1 = await w2.market.beginHaggleTurn(id2, "buyer");
        await w2.market.haggleError(id2, t1?.token as string);
        const t2 = await w2.market.beginHaggleTurn(id2, "buyer");
        await w2.market.endHaggleTurn(id2, t2?.token as string, true);
        expect((await w2.dealOf()).haggleErrors).toBe(0);
      });

      it("짝이 된 뒤 2시간이 지나도 흥정이 안 끝났으면 기한이 지났어요로 접는다", async () => {
        const w = await talking();
        w.setNow(T0 + HAGGLE_DEADLINE_MS);
        await w.market.runHaggleSweep();
        expect(await w.dealOf()).toMatchObject({ status: "failed", failReason: "expired" });
      });

      it("흥정 중에 매물이나 구하기를 내리면 거래를 접고 내린다 (상대는 다시 열린다)", async () => {
        const w = await talking();
        await w.market.withdrawListing(w.sellerUser, w.listing.id);
        expect(await w.dealOf()).toMatchObject({ status: "failed", failReason: "declined" });
        expect((await w.repo.listing(w.listing.id))?.status).toBe("withdrawn");
        expect((await w.repo.want(w.want.id))?.status).toBe("wanting");
        expect(w.push.sent.filter((p) => p.kind === "deal_failed").map((p) => p.userId).filter((u) => [w.sellerUser, w.buyerUser].includes(u))).toEqual([w.buyerUser]);
        const w2 = await talking();
        await w2.market.withdrawWant(w2.buyerUser, w2.want.id);
        expect(await w2.dealOf()).toMatchObject({ status: "failed", failReason: "declined" });
        expect((await w2.repo.want(w2.want.id))?.status).toBe("withdrawn");
        expect((await w2.repo.listing(w2.listing.id))?.status).toBe("listed");
        // 성사 제안 뒤에는 지금처럼 내릴 수 없다
        const w3 = await matched();
        await expect(w3.market.withdrawListing(w3.sellerUser, w3.listing.id)).rejects.toMatchObject({ code: "MARKET_LISTING_CLOSED" });
      });
    });

    it("판매자의 답이 성사 뒤에 오면 이야기에 적지 않는다 (물음은 닫힌 것으로 본다)", async () => {
      const w = await talking();
      const id = (await w.dealOf()).id;
      expect(await w.market.askOwner(id, "배터리 효율은요?")).toBe("asked");
      const at = (await w.dealOf()).ownerQuestionAt?.getTime() as number;
      await haggleAgree(w);
      expect(await w.market.ownerQuestionStatus(ownerQuestionId(id, at), false)).toBe("closed");
      expect(await w.market.relayOwnerAnswer(w.sellerUser, ownerQuestionId(id, at), "90%예요", "k1")).toEqual({ status: "none" });
      expect(await texts(w, id)).not.toContain("90%예요");
    });
  });

  describe("체인 맞추기 (reconcile)", () => {
    const alerts: string[] = [];
    const spy = vi.spyOn(Logger.prototype, "error").mockImplementation((m: unknown) => void alerts.push(String(m)));
    afterEach(() => {
      alerts.length = 0;
    });
    afterAll(() => spy.mockRestore());
    const ref = (w: World): `0x${string}` => errandRefToBytes32(w.buyErrand);

    it("보냈는지 알 수 없을 때(올라갔다): DB는 안 바꾸고 다시 보내지도 않고, reconcile이 체인을 읽어 DB를 맞춘다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.escrow.unknownNext = { applied: true };
      const view = await w.market.handed(w.sellerUser, id);
      expect(view.status).toBe("funded"); // DB는 그대로
      expect(w.escrow.attempts).toBe(2); // open, markShipped
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.reconcile && j.key === "deal:" + id)).toBe(true);
      expect(alerts.some((a) => a.includes("결과를 알 수 없다"))).toBe(true);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("handed");
      expect(w.escrow.attempts).toBe(2); // 다시 보내지 않았다
      expect(w.push.sent.filter((p) => p.kind === "deal_handed")).toHaveLength(1);
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.autoReceive)).toBe(true);
      expect(alerts.some((a) => a.includes("체인이 DB보다 앞서"))).toBe(true);
    });

    it("알 수 없을 때(안 올라갔다): reconcile은 아무것도 안 하고, 사용자가 다시 누르면 그때 보낸다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.escrow.unknownNext = { applied: false };
      await w.market.handed(w.sellerUser, id);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("funded");
      expect(w.escrow.attempts).toBe(2);
      const v = await w.market.handed(w.sellerUser, id);
      expect(v.status).toBe("handed");
      expect(w.escrow.attempts).toBe(3);
    });

    it("호출은 올라갔는데 DB를 못 옮긴 거래를 사용자가 다시 눌러도 다시 보내지 않고 맞춘다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.escrow.state.set(ref(w), 2); // markShipped가 체인에 올라갔지만 DB는 funded
      const before = w.escrow.attempts;
      const v = await w.market.handed(w.sellerUser, id);
      expect(v.status).toBe("handed");
      expect(w.escrow.attempts).toBe(before);
    });

    it("실패한 자동 받음으로 handed에 남은 거래는 reconcile이 마저 한다 (받음 처리)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 연결 실패");
      await expect(w.jobs.run(JOBS.autoReceive, { dealId: id })).rejects.toThrow();
      expect((await w.dealOf()).status).toBe("handed");
      w.setNow(T0 + AUTO_RECEIVE_MS - 1);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("handed"); // 아직 이르다
      w.setNow(T0 + AUTO_RECEIVE_MS);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("received");
      expect(w.escrow.calls.filter((c) => c.fn === "markReceived")).toHaveLength(1);
    });

    it("정산, 노쇼 환불도 기한이 지나 못 한 것을 reconcile이 한다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      w.setNow(T0 + HOLD_MS);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("released");
      const w2 = await funded();
      w2.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w2.market.runReconcile();
      expect((await w2.dealOf()).status).toBe("refunded");
    });

    it("체인이 여러 단계 앞서 있으면 DB가 차례로 따라간다 (알림을 남긴다)", async () => {
      const w = await funded();
      w.escrow.state.set(ref(w), 3); // 체인은 Received
      await w.market.runReconcile();
      const deal = await w.dealOf();
      expect(deal.status).toBe("received");
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.release)).toBe(true);
      expect(alerts.filter((a) => a.includes("체인이 DB보다 앞서")).length).toBeGreaterThan(0);
    });

    it("DB가 체인보다 앞서 있으면 알림만 남기고 건드리지 않는다", async () => {
      const w = await funded();
      await t.pool.query("update deals set status = 'handed' where listing_id = $1", [w.listing.id]);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("handed");
      expect(alerts.some((a) => a.includes("DB가 체인보다 앞서"))).toBe(true);
    });

    it("에스크로 열기가 실패하면 닫힌 반복 없이 reconcile이 다시 연다 (체인이 이미 열렸으면 호출 없이 DB만 맞춘다)", async () => {
      const w = await agreed();
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 연결 실패");
      await w.payBuyer();
      expect((await w.dealOf()).status).toBe("seller_agreed");
      expect(alerts.some((a) => a.includes("결제 뒤 처리 실패"))).toBe(true);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("funded");
      expect(w.escrow.calls.filter((c) => c.fn === "open")).toHaveLength(1);
      const w2 = await agreed();
      await w2.errands.applyEvent(w2.buyErrand, { type: "consent_used", source: "user" });
      w2.escrow.failNext = new AppError("INTERNAL", "열기 실패");
      logSeq += 1;
      await w2.errands.applyEvent(w2.buyErrand, { type: "paid", source: "chain", txHash: txHash(logSeq), logIndex: 0 });
      w2.escrow.state.set(ref(w2), 1); // 사실은 올라가 있었다
      const before = w2.escrow.attempts;
      await w2.market.runReconcile();
      expect((await w2.dealOf()).status).toBe("funded");
      expect(w2.escrow.attempts).toBe(before);
    });

    it("결제가 거래가 접힌 뒤에 들어오면 알림을 남기고, 결제 7일 뒤 열지 않은 돈을 돌려보내는 작업을 건다", async () => {
      const w = await agreed();
      const id = (await w.dealOf()).id;
      await w.jobs.run(JOBS.confirmTimeout, { dealId: id, stage: "buyer" });
      expect((await w.dealOf()).status).toBe("failed");
      const buyer = await w.errands.find(w.buyErrand);
      const paidAt = T0 + 3 * HOUR;
      w.payments.set(ref(w), { status: "paid", paidAtMs: paidAt, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      await w.market.onErrandChanged({ errandId: w.buyErrand, userId: w.buyerUser, from: "running", to: "waiting_external", eventType: "paid", substep: null });
      expect(alerts.some((a) => a.includes("접힌 거래에 결제가 들어왔다"))).toBe(true);
      const job = w.jobs.enqueued.find((j) => j.name === JOBS.refundUnopened);
      expect(job?.runAt?.getTime()).toBe(paidAt + REFUND_UNOPENED_AFTER_MS + 60_000);
      // 7일 전에는 보내지 않는다
      w.setNow(paidAt + REFUND_UNOPENED_AFTER_MS);
      await w.jobs.run(JOBS.refundUnopened, { dealId: id });
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnopened");
      w.setNow(paidAt + REFUND_UNOPENED_AFTER_MS + 1000);
      await w.jobs.run(JOBS.refundUnopened, { dealId: id });
      expect(w.escrow.calls.filter((c) => c.fn === "refundUnopened")).toHaveLength(1);
      // 환불이 끝나면(결제 refunded) 더 하지 않는다
      w.payments.set(ref(w), { status: "refunded", paidAtMs: paidAt, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      await w.jobs.run(JOBS.refundUnopened, { dealId: id });
      expect(w.escrow.calls.filter((c) => c.fn === "refundUnopened")).toHaveLength(1);
    });

    it("늦은 결제: 구하기를 내려 같은 errandRef로 다시 맞추지 않고, 알림은 한 번만, 9일이 지나도 환불 작업을 다시 건다 (돌려받으면 멈춘다)", async () => {
      const w = await agreed();
      const id = (await w.dealOf()).id;
      await w.jobs.run(JOBS.confirmTimeout, { dealId: id, stage: "buyer" });
      const q = (await w.errands.find(w.buyErrand))?.quote as { quoteHash: `0x${string}` };
      const paidAt = T0;
      w.payments.set(ref(w), { status: "paid", paidAtMs: paidAt, quoteHash: q.quoteHash });
      await w.market.runReconcile();
      await w.market.runReconcile();
      expect(alerts.filter((a) => a.includes("접힌 거래에 결제가 들어왔다"))).toHaveLength(1);
      expect((await t.pool.query("select status from wants where id = $1", [w.want.id])).rows[0].status).toBe("withdrawn");
      expect((await t.pool.query("select late_payment_at from deals where id = $1", [id])).rows[0].late_payment_at).not.toBeNull();
      // 9일이 훨씬 지나도 아직 못 돌려받았으면 다시 건다
      w.jobs.enqueued.length = 0;
      w.setNow(T0 + 30 * 24 * HOUR);
      await w.market.runReconcile();
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened && j.key === "deal:" + id)).toBe(true);
      expect(alerts.filter((a) => a.includes("접힌 거래에 결제가 들어왔다"))).toHaveLength(1);
      // 돌려받으면 더 살피지 않는다
      w.payments.set(ref(w), { status: "refunded", paidAtMs: paidAt, quoteHash: q.quoteHash });
      await w.market.runReconcile();
      expect((await t.pool.query("select late_payment_at from deals where id = $1", [id])).rows[0].late_payment_at).toBeNull();
      w.jobs.enqueued.length = 0;
      await w.market.runReconcile();
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened)).toBe(false);
    });

    it("합의 환불(settleByBoth)로 체인이 환불 상태가 되면 노쇼가 아니다. 우리가 노쇼 환불을 보내 환불된 것만 노쇼다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.escrow.state.set(ref(w), 6); // 체인에서 둘이 합의해 환불됨
      await w.market.runReconcile();
      const deal = await w.dealOf();
      expect(deal.status).toBe("refunded");
      expect(deal.noShow).toBe(false);
      expect((await w.market.reputation(w.sellerUser)).noShows).toBe(0);
      expect(id).toBe(deal.id);
    });

    it("열기 결과를 알 수 없었으면 다시 보내지 않고 체인만 읽는다 (사람이 확인한 뒤 forceOpen)", async () => {
      const w = await agreed();
      const buyer = await w.errands.find(w.buyErrand);
      const id = (await w.dealOf()).id;
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      w.escrow.unknownNext = { applied: false };
      await w.payBuyer();
      expect(w.escrow.attempts).toBe(1);
      await w.market.fund(id);
      await w.market.runReconcile();
      expect(w.escrow.attempts).toBe(1); // 다시 보내지 않았다
      expect(alerts.filter((a) => a.includes("forceOpen"))).toHaveLength(1);
      await w.market.forceOpen(id);
      expect(w.escrow.attempts).toBe(2);
      expect((await w.dealOf()).status).toBe("funded");
    });

    it("열기 결과를 알 수 없었는데 기한이 가까워지면 다시 열지 않고 접어 열지 않은 돈 환불 길로 보낸다 (돈이 갇히지 않는다)", async () => {
      const w = await agreed();
      const buyer = await w.errands.find(w.buyErrand);
      const deal = await w.dealOf();
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      w.escrow.unknownNext = { applied: false };
      await w.payBuyer();
      expect((await w.dealOf()).status).toBe("seller_agreed");
      expect((await w.dealOf()).openUnknownAt).not.toBeNull();
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened)).toBe(false);
      w.setNow((deal.shipBy as Date).getTime() - FUND_MARGIN_MS + 1);
      await w.market.fund(deal.id);
      expect((await w.dealOf()).status).toBe("failed");
      expect(w.escrow.attempts).toBe(1); // 다시 보내지 않았다
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened && j.key === "deal:" + deal.id)).toBe(true);
    });

    it("열기 결과를 몰라 접었는데 열기가 나중에 닿아 체인이 Funded가 되면: 기록하고 구매자에게 알리고, 건넬 기한 뒤 구매자에게 노쇼 환불을 건다 (reconcile과 환불 작업 모두, 알림은 한 번)", async () => {
      const w = await agreed();
      const buyer = await w.errands.find(w.buyErrand);
      const deal = await w.dealOf();
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      w.escrow.unknownNext = { applied: false };
      await w.payBuyer();
      w.setNow((deal.shipBy as Date).getTime() - FUND_MARGIN_MS + 1);
      await w.market.fund(deal.id);
      expect((await w.dealOf()).status).toBe("failed");
      w.escrow.state.set(ref(w), 1); // 올라가 있던 열기가 나중에 닿았다
      const said: { userId: string; event: { type: string; text?: string; errandId?: string } }[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: { userId: string; event: { type: string; text?: string; errandId?: string } }) => said.push(e));
      await w.market.runReconcile();
      expect(alerts.some((a) => a.includes("체인 에스크로가 열려 있다"))).toBe(true);
      // DR-46: 푸시와 대화 안 한 줄
      expect(w.push.sent.find((p) => p.key === "deal:" + deal.id + ":stuck-funded")).toMatchObject({ title: "돌려받을 거예요", body: "거래가 늦게 열려서, 건넬 기한이 지나면 " + formatWon(deal.price as bigint) + "을 자동으로 돌려드려요." });
      expect(said.filter((x) => x.event.type === "say")).toMatchObject([{ userId: w.buyerUser, event: { text: "거래가 늦게 열렸어용. 기한이 지나면 돈은 자동으로 돌아와용.", errandId: w.buyErrand } }]);
      const shipJob = w.jobs.enqueued.filter((j) => j.name === JOBS.shipBy && j.key === "deal:" + deal.id).at(-1);
      expect(shipJob?.runAt?.getTime()).toBe((deal.shipBy as Date).getTime() + 1000);
      expect(w.push.sent.filter((p) => p.userId === w.buyerUser && p.key === "deal:" + deal.id + ":stuck-funded")).toHaveLength(1);
      await w.jobs.run(JOBS.refundUnopened, { dealId: deal.id });
      await w.market.runReconcile();
      expect(w.push.sent.filter((p) => p.key === "deal:" + deal.id + ":stuck-funded")).toHaveLength(1); // 알림은 한 번
      // 기한 전에는 보내지 않고, 지나면 구매자 쪽 노쇼 환불만 한 번 보낸다
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
      w.setNow((deal.shipBy as Date).getTime() + 2000);
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      expect(w.escrow.calls.filter((c) => c.fn === "refundUnshipped")).toHaveLength(1);
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("resolve");
      expect(w.jobs.options.get(JOBS.shipBy)?.retryLimit).toBe(0);
    });

    it("forceOpen은 열기 결과를 알 수 없어 멈춘 거래에만 쓴다", async () => {
      const w = await agreed();
      await expect(w.market.forceOpen((await w.dealOf()).id)).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("노쇼 환불을 체인이 거절하면 노쇼 표시를 지운다 (환불이 일어나지 않았다)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 WrongState");
      await expect(w.jobs.run(JOBS.shipBy, { dealId: id })).rejects.toBeDefined();
      expect((await w.dealOf()).shipRefundAttemptedAt).toBeNull();
      expect((await w.dealOf()).status).toBe("funded");
    });

    it("판정은 보내기 전에 누가 어느 쪽으로 했는지 남긴다. 결과를 알 수 없어도 기록은 남고, 체인이 거절하면 지운다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "other", note: "시험" });
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 WrongState");
      await expect(w.market.resolve(id, true, "admin")).rejects.toBeDefined();
      const row = async () => (await t.pool.query("select resolved_to, resolved_by from deal_disputes where deal_id = $1", [id])).rows[0] as { resolved_to: string | null; resolved_by: string | null };
      expect(await row()).toEqual({ resolved_to: null, resolved_by: null });
      w.escrow.unknownNext = { applied: false };
      await expect(w.market.resolve(id, false, "admin")).rejects.toMatchObject({ code: "INTERNAL" });
      expect(await row()).toEqual({ resolved_to: "buyer", resolved_by: "admin" });
    });

    it("판정 결과를 알 수 없어 기록만 남은 거래는 반대 방향으로 다시 판정할 수 없고, 같은 방향은 다시 보낼 수 있다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "other", note: "시험" });
      w.escrow.unknownNext = { applied: false };
      await expect(w.market.resolve(id, false, "admin")).rejects.toMatchObject({ code: "INTERNAL" });
      const attempts = w.escrow.attempts;
      await expect(w.market.resolve(id, true, "admin")).rejects.toMatchObject({ code: "VALIDATION" });
      expect(w.escrow.attempts).toBe(attempts); // 반대 방향은 보내지 않았다
      expect((await t.pool.query("select resolved_to from deal_disputes where deal_id = $1", [id])).rows[0]).toEqual({ resolved_to: "buyer" });
      await w.market.resolve(id, false, "admin"); // 같은 방향은 다시 보낼 수 있다
      expect(w.escrow.attempts).toBe(attempts + 1);
    });

    it("동시에 반대 방향으로 판정해도 하나만 통과하고, 지는 쪽은 VALIDATION이다 (기록은 하나)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "other", note: "시험" });
      const repo = (w.market as unknown as { repo: { resolveDispute(d: string, to: "seller" | "buyer", by: string): Promise<unknown> } }).repo;
      const both = await Promise.all([repo.resolveDispute(id, "seller", "a"), repo.resolveDispute(id, "buyer", "b")]);
      expect(both.filter((r) => r !== undefined)).toHaveLength(1);
      const settled = await Promise.allSettled([w.market.resolve(id, true, "admin"), w.market.resolve(id, false, "admin")]);
      expect(settled.filter((r) => r.status === "rejected")).not.toHaveLength(0);
      expect(settled.some((r) => r.status === "rejected" && (r.reason as { code?: string }).code === "VALIDATION")).toBe(true);
    });

    it("같은 방향으로 다시 보낸 판정이 WrongState로 되돌려져도 앞선 호출의 기록은 지워지지 않는다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "other", note: "시험" });
      w.escrow.unknownNext = { applied: false };
      await expect(w.market.resolve(id, false, "admin")).rejects.toMatchObject({ code: "INTERNAL" });
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 WrongState");
      await expect(w.market.resolve(id, false, "admin2")).rejects.toBeDefined();
      expect((await t.pool.query("select resolved_to, resolved_by from deal_disputes where deal_id = $1", [id])).rows[0]).toEqual({ resolved_to: "buyer", resolved_by: "admin" });
    });

    it("같은 구매자 심부름으로 더 새로 만든 거래가 있으면 접힌 옛 거래로는 열린 에스크로를 건드리지 않는다", async () => {
      const w = await agreed();
      const buyer = await w.errands.find(w.buyErrand);
      const deal = await w.dealOf();
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      w.escrow.unknownNext = { applied: false };
      await w.payBuyer();
      w.setNow((deal.shipBy as Date).getTime() - FUND_MARGIN_MS + 1);
      await w.market.fund(deal.id);
      expect((await w.dealOf()).status).toBe("failed");
      w.escrow.state.set(ref(w), 1);
      const repo = (w.market as unknown as { repo: { dealByBuyerErrand(id: string): Promise<unknown> } }).repo;
      const spy = vi.spyOn(repo, "dealByBuyerErrand").mockResolvedValue({ ...deal, id: "00000000-0000-7000-8000-000000000000" });
      await w.market.runReconcile();
      expect(w.push.sent.some((p) => p.key === "deal:" + deal.id + ":stuck-funded")).toBe(false);
      w.setNow((deal.shipBy as Date).getTime() + 2000);
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
      spy.mockRestore();
    });

    it("늦은 결제로 구하기를 내릴 때, 같은 구하기로 새로 맞춘 거래도 접는다 (같은 구매자 심부름은 다시 결제될 수 없다)", async () => {
      const w = await agreed();
      const id = (await w.dealOf()).id;
      await w.jobs.run(JOBS.confirmTimeout, { dealId: id, stage: "buyer" });
      // 같은 구하기에 새 거래가 맞춰진 상황을 만든다 (이전 거래를 본떠 제안 상태로)
      const cols = (await t.pool.query("select column_name from information_schema.columns where table_name = 'deals' order by ordinal_position")).rows.map((r) => r.column_name as string);
      const select = cols.map((c) => (c === "id" ? "gen_random_uuid()" : c === "status" ? "'proposed'" : c)).join(", ");
      await t.pool.query("insert into deals (" + cols.join(", ") + ") select " + select + " from deals where id = $1", [id]);
      const openSql = "select status from deals where want_id = $1 and status in ('matched','proposed','seller_agreed')";
      expect((await t.pool.query(openSql, [w.want.id])).rowCount).toBe(1); // 새 거래가 실제로 있다
      const q = (await w.errands.find(w.buyErrand))?.quote as { quoteHash: `0x${string}` };
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: q.quoteHash });
      await w.market.runReconcile();
      const open = (await t.pool.query("select status from deals where want_id = $1 and status in ('matched','proposed','seller_agreed')", [w.want.id])).rowCount;
      expect(open).toBe(0);
    });

    it("접힌 거래의 늦은 결제는 사건이 없어도 reconcile이 찾는다. 다른 조건의 결제는 건드리지 않는다", async () => {
      const w = await matched();
      await w.market.decline(w.sellErrand);
      expect((await w.dealOf()).status).toBe("failed");
      const hash = ("0x" + "ab".repeat(32)) as `0x${string}`;
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: hash }); // 이 거래 조건의 결제가 아니다
      await w.market.runReconcile();
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened)).toBe(false);
      // 조건이 맞는 결제: 접힌 거래도 가격까지 갔으므로 해시가 나온다 (seller_agreed로 간 거래로 시험)
      const w2 = await agreed();
      await w2.jobs.run(JOBS.confirmTimeout, { dealId: (await w2.dealOf()).id, stage: "buyer" });
      const q = (await w2.errands.find(w2.buyErrand))?.quote as { quoteHash: `0x${string}` };
      w2.payments.set(ref(w2), { status: "paid", paidAtMs: T0, quoteHash: q.quoteHash });
      await w2.market.runReconcile();
      expect(w2.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened)).toBe(true);
    });

    it("결제는 됐는데 건넬 기한이 가까워 안전하게 못 열면 열지 않고 접는다 (판매자 매물은 다시 열고, 구매자 구하기는 다시 열지 않는다)", async () => {
      const w = await agreed();
      const buyer = await w.errands.find(w.buyErrand);
      const deal = await w.dealOf();
      w.payments.set(ref(w), { status: "paid", paidAtMs: T0, quoteHash: (buyer?.quote as { quoteHash: `0x${string}` }).quoteHash });
      w.setNow((deal.shipBy as Date).getTime() - FUND_MARGIN_MS + 1);
      await w.payBuyer();
      expect((await w.dealOf()).status).toBe("failed");
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("open");
      expect((await t.pool.query("select status from listings where id = $1", [w.listing.id])).rows[0].status).toBe("listed");
      expect((await t.pool.query("select status from wants where id = $1", [w.want.id])).rows[0].status).toBe("withdrawn");
      expect((await w.state(w.buyErrand))?.status).toBe("waiting_external"); // 환불 확정까지 기다린다
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.refundUnopened)).toBe(true);
      // 건넬 기한을 못 지켜 접힌 것은 값이나 조건이 안 맞은 것(mismatch)이 아니라 이야기가 끝났어요(closed, DR-97)
      expect((await w.dealOf()).failReason).toBe("deadline");
      expect((await w.peer.listThreads(w.sellerUser, "done", undefined)).threads.filter((x) => x.errandId === w.sellErrand)).toMatchObject([{ status: "closed" }]);
    });

    it("약속 시각은 지금부터 확인 2시간 + 결제 2시간 + 1시간 뒤여야 한다", async () => {
      const early = await talking({ slots: [new Date(T0 + MIN_LEAD_MS - 1000).toISOString()] });
      await haggleAgree(early);
      expect((await early.dealOf()).status).toBe("failed");
      const ok = await talking({ slots: [new Date(T0 + MIN_LEAD_MS).toISOString()] });
      await haggleAgree(ok);
      expect((await ok.dealOf()).status).toBe("proposed");
      // 확인과 결제를 끝까지 써도 건넬 기한이 남는다
      expect((await ok.dealOf()).shipBy?.getTime()).toBe(T0 + MIN_LEAD_MS + SHIP_GRACE_MS);
      expect(T0 + 2 * CONFIRM_WINDOW_MS + FUND_MARGIN_MS).toBeLessThan(T0 + MIN_LEAD_MS + SHIP_GRACE_MS);
    });

    it("노쇼 환불과 구매자 쪽 판정은 구하기를 시장에 다시 올리지 않는다", async () => {
      const w = await funded();
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w.jobs.run(JOBS.shipBy, { dealId: (await w.dealOf()).id });
      expect((await t.pool.query("select status from wants where id = $1", [w.want.id])).rows[0].status).toBe("withdrawn");
      expect((await t.pool.query("select status from listings where id = $1", [w.listing.id])).rows[0].status).toBe("withdrawn");
      const w2 = await funded();
      const id2 = (await w2.dealOf()).id;
      await w2.market.handed(w2.sellerUser, id2);
      await w2.market.dispute(w2.buyerUser, id2, { reason: "broken" });
      await w2.market.resolve(id2, false, "admin");
      expect((await t.pool.query("select status from wants where id = $1", [w2.want.id])).rows[0].status).toBe("withdrawn");
      expect((await w2.state(w2.buyErrand))?.status).toBe("waiting_external"); // 환불 확정은 인덱서가 (체인 로그)
    });

    it("판정 결과를 알 수 없으면 오류로 알리고 DB는 그대로, reconcile이 체인을 읽어 맞춘다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "broken" });
      w.escrow.unknownNext = { applied: true };
      await expect(w.market.resolve(id, true, "admin")).rejects.toMatchObject({ code: "INTERNAL" });
      expect((await w.dealOf()).status).toBe("disputed");
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("released");
    });
  });

  // ------------------------------------------------------------ 판정, 별점, 평판
  describe("판정, 별점, 평판", () => {
    async function disputed(): Promise<World> {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "broken" });
      return w;
    }

    it("판정은 이의가 걸린 거래만, 방향만. 판매자에게: 정산, 구매자에게: 환불", async () => {
      const w = await disputed();
      const id = (await w.dealOf()).id;
      await expect(w.market.resolve((await funded().then(async (x) => (await x.dealOf()).id)), true, "admin")).rejects.toMatchObject({ code: "VALIDATION" });
      await w.market.resolve(id, true, "admin");
      expect(w.escrow.calls.at(-1)).toMatchObject({ fn: "resolve", toSeller: true });
      expect((await w.dealOf()).status).toBe("released");
      expect(await w.state(w.sellErrand)).toEqual({ status: "done", substep: null });
      expect((await t.pool.query("select resolved_to, resolved_by from deal_disputes where deal_id = $1", [id])).rows[0]).toEqual({ resolved_to: "seller", resolved_by: "admin" });

      const w2 = await disputed();
      await w2.market.resolve((await w2.dealOf()).id, false, "admin");
      expect(w2.escrow.calls.at(-1)).toMatchObject({ fn: "resolve", toSeller: false });
      expect((await w2.dealOf()).status).toBe("refunded");
      expect(await w2.state(w2.sellErrand)).toEqual({ status: "cancelled", substep: null });
    });

    it("별점: 정산이 끝난 거래만, 참여자만, 한 사람이 한 번. 평판은 거래 수와 평균", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await expect(w.market.rate(w.buyerUser, id, 5)).rejects.toMatchObject({ code: "VALIDATION" });
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      w.setNow(T0 + HOLD_MS);
      await w.jobs.run(JOBS.release, { dealId: id });
      await w.market.rate(w.buyerUser, id, 5);
      await w.market.rate(w.buyerUser, id, 1); // 두 번째는 무시 (처음 값이 남는다)
      await w.market.rate(w.sellerUser, id, 4);
      const stranger = await insertUser(t.db);
      await expect(w.market.rate(stranger, id, 5)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await w.market.reputation(w.sellerUser)).toEqual({ deals: 1, stars: 5, noShows: 0, verified: false });
      expect(await w.market.reputation(w.buyerUser)).toEqual({ deals: 1, stars: 4, noShows: 0, verified: false });
      expect(await w.market.myReputation(w.sellerUser)).toMatchObject({ verified: true });
    });
  });

  // ------------------------------------------------------------ 한계 가격이 새지 않는다
  describe("한계 가격 유출 검사", () => {
    it("처음부터 끝까지 가는 동안 최저가, 최고가가 응답, 카드, 푸시, 작업, 이야기 기록, 에스크로 호출 어디에도 없다", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      await w.market.received(w.buyerUser, id);
      await w.market.dispute(w.buyerUser, id, { reason: "other", note: "시험" });
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", id);
      const sellerView: DealView = await w.market.dealView(w.sellerUser, deal);
      const buyerView: DealView = await w.market.dealView(w.buyerUser, deal);
      const listingForBuyer = await w.market.getListing(w.buyerUser, w.listing.id);
      const mine = [await w.market.mine(w.sellerUser), await w.market.mine(w.buyerUser)];
      const outsiders = [
        sellerView,
        buyerView,
        listingForBuyer,
        mine,
        w.cards.seen.filter((s) => s.card === "dealSeller" || s.card === "dealBuyer"), // 상대에게 가는 카드 (초안 카드는 본인 것)
        w.push.sent,
        w.jobs.enqueued,
        w.escrow.calls,
        (await t.pool.query("select text from peer_lines where thread_id = $1", [thread?.id])).rows,
        (await t.pool.query("select quote_json, amount from errands where id in ($1, $2)", [w.sellErrand, w.buyErrand])).rows,
      ];
      const text = dump(outsiders);
      for (const secret of [won(FLOOR_WON), won(CEILING_WON)]) expect(text).not.toContain(secret.toString());
      // 성사가는 보인다 (성사 뒤)
      expect(text).toContain(won(MIDDLE_WON).toString());
    });

    it("거래 보기에는 상대의 user id가 없고 peerRef만 있다 (거래마다 다르고 보는 사람마다 다르다). peerRef로 막으면 상대만 막힌다", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const sellerView = await w.market.dealView(w.sellerUser, deal);
      const buyerView = await w.market.dealView(w.buyerUser, deal);
      for (const [view, other] of [[sellerView, w.buyerUser], [buyerView, w.sellerUser]] as const) {
        expect(JSON.stringify(view)).not.toContain(other);
        expect(view.peerRef).toMatch(/^pr_/);
      }
      expect(sellerView.peerRef).not.toBe(buyerView.peerRef);
      // errandId는 보는 사람 자기 쪽 심부름 (내 중고에서 상세를 연다)
      expect(sellerView.errandId).toBe(w.sellErrand);
      expect(buyerView.errandId).toBe(w.buyErrand);
      expect(await w.peer.isBlocked(w.sellerUser, w.buyerUser)).toBe(false);
      await w.peer.blockByRef(w.sellerUser, sellerView.peerRef);
      expect(await w.peer.isBlocked(w.sellerUser, w.buyerUser)).toBe(true);
    });

    it("성사 전 거래 보기에는 가격, 약속이 없다", async () => {
      const w = await makeWorld({ highest: 70_000 });
      await w.market.runMatch();
      const deal = await w.dealOf(); // 접힌 거래
      const view = await w.market.dealView(w.buyerUser, deal);
      expect(view).not.toHaveProperty("price");
      expect(view).not.toHaveProperty("meetAt");
      expect(view).not.toHaveProperty("place");
    });

    it("남의 매물과 거래는 NOT_FOUND (거래 상대의 매물만 볼 수 있다)", async () => {
      const w = await matched();
      const stranger = await insertUser(t.db);
      await expect(w.market.getListing(stranger, w.listing.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(w.market.getDeal(stranger, (await w.dealOf()).id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(w.market.getListing(w.buyerUser, w.listing.id)).resolves.toMatchObject({ id: w.listing.id });
    });
  });

  // ------------------------------------------------------------ 용이끼리 탭 (Y-36)
  describe("용이끼리 탭: 이야기 목록과 이야기 화면 재료", () => {
    it("짝이 지어지면 판매자는 내 확인 필요(성사 제안), 구매자는 거래 중 (DR-111). 가격은 맞춘 가격, 제목 줄에 만날 곳", async () => {
      const w = await matched();
      const seller = await w.peer.listThreads(w.sellerUser, "live", undefined);
      const buyer = await w.peer.listThreads(w.buyerUser, "live", undefined);
      expect(seller.needsYou).toBe(true);
      expect(buyer.needsYou).toBe(false);
      expect(seller.threads.filter((x) => x.errandId === w.sellErrand)).toMatchObject([
        { kind: "market", role: "seller", status: "needs_you", kindLabel: "중고 · 파는 중", title: "에어팟 프로 2세대 · 합정", theirs: { name: "별용이", species: "star" } },
      ]);
      expect(buyer.threads.filter((x) => x.errandId === w.buyErrand)).toMatchObject([{ role: "buyer", status: "trading", kindLabel: "중고 · 사는 중", theirs: { name: "꽃용이", species: "flower" } }]);
      const thread = (await w.peer.threadByRef("market", (await w.dealOf()).id)) as { id: string };
      const detail = await w.peer.threadDetail(w.sellerUser, thread.id);
      expect(detail.thread.title).toBe("에어팟 프로 2세대 · 합정"); // 이야기 화면 머리도 같은 제목
      expect(detail.summary).toMatchObject({
        title: "에어팟 프로 2세대",
        tag: "중고 · 내가 파는 중",
        lines: [{ label: "맞춘 가격", value: formatWon(won(MIDDLE_WON)) }, { label: "만날 곳", value: "합정" }, { label: "상태", value: "내 확인 필요" }],
        privateNote: "내 최저가는 상대 용이에게 보이지 않아요",
      });
      expect(detail.summary.photoUrl).toContain("ttl=300");
      const buyerDetail = await w.peer.threadDetail(w.buyerUser, thread.id);
      expect(buyerDetail.summary.privateNote).toBe("내 최고가는 상대 용이에게 보이지 않아요");
      expect(buyerDetail.summary.lines.map((l) => l.label)).toEqual(["맞춘 가격", "만날 곳", "상태"]);
    });

    it("판매자가 확인하면 구매자가 내 확인 필요가 되고, 결제하면 둘 다 진행 중 탭의 거래 중 (끝남이 아니다, DR-93)", async () => {
      const w = await agreed();
      expect((await w.peer.listThreads(w.buyerUser, "live", undefined)).threads.filter((x) => x.errandId === w.buyErrand)).toMatchObject([{ status: "needs_you" }]);
      expect((await w.peer.listThreads(w.sellerUser, "live", undefined)).threads.filter((x) => x.errandId === w.sellErrand)).toMatchObject([{ status: "trading" }]); // 판매자는 확인을 마쳐 거래 중 (DR-111)
      await w.payBuyer();
      for (const [user, errand, label] of [[w.sellerUser, w.sellErrand, "중고 · 파는 중"], [w.buyerUser, w.buyErrand, "중고 · 사는 중"]] as const) {
        expect((await w.peer.listThreads(user, "live", undefined)).threads.filter((x) => x.errandId === errand)).toMatchObject([{ status: "trading", kindLabel: label }]);
        expect((await w.peer.listThreads(user, "done", undefined)).threads.filter((x) => x.errandId === errand)).toEqual([]);
      }
    });

    it("건넴, 받음도 거래 중, 문제 신고는 확인 중 (둘 다 진행 중 탭), 정산이 끝나면 내가 판 쪽은 팔았어요 산 쪽은 샀어요 (끝남 탭)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      const statusOf = async (user: string, errand: string, tab: "live" | "done") => (await w.peer.listThreads(user, tab, undefined)).threads.filter((x) => x.errandId === errand).map((x) => ({ status: x.status, kindLabel: x.kindLabel }));
      await w.market.handed(w.sellerUser, id);
      expect(await statusOf(w.sellerUser, w.sellErrand, "live")).toEqual([{ status: "trading", kindLabel: "중고 · 파는 중" }]);
      await w.market.received(w.buyerUser, id);
      expect(await statusOf(w.buyerUser, w.buyErrand, "live")).toEqual([{ status: "trading", kindLabel: "중고 · 사는 중" }]);
      await w.market.dispute(w.buyerUser, id, { reason: "other" });
      expect(await statusOf(w.buyerUser, w.buyErrand, "live")).toEqual([{ status: "checking", kindLabel: "중고 · 사는 중" }]);
      expect(await statusOf(w.sellerUser, w.sellErrand, "done")).toEqual([]);
      // 정산이 끝난 거래 (이의 없이)
      const w2 = await funded();
      const id2 = (await w2.dealOf()).id;
      await w2.market.handed(w2.sellerUser, id2);
      await w2.market.received(w2.buyerUser, id2);
      w2.setNow(T0 + HOLD_MS);
      await w2.jobs.run(JOBS.release, { dealId: id2 });
      const done = async (user: string, errand: string) => (await w2.peer.listThreads(user, "done", undefined)).threads.filter((x) => x.errandId === errand).map((x) => ({ status: x.status, kindLabel: x.kindLabel }));
      expect(await done(w2.sellerUser, w2.sellErrand)).toEqual([{ status: "sold", kindLabel: "중고 · 팔았음" }]);
      expect(await done(w2.buyerUser, w2.buyErrand)).toEqual([{ status: "bought", kindLabel: "중고 · 샀음" }]);
    });

    it("가격이 안 맞아 접힌 거래는 끝남 탭의 안 맞았어요 (공개 가격, 안 맞음)", async () => {
      const w = await makeWorld({ highest: 70_000 });
      await w.market.runMatch();
      await walkAway(w);
      const done = (await w.peer.listThreads(w.buyerUser, "done", undefined)).threads.filter((x) => x.errandId === w.buyErrand);
      expect(done).toMatchObject([{ status: "mismatch", kindLabel: "중고 · 안 맞음" }]);
      expect((await w.dealOf()).failReason).toBe("price");
      const detail = await w.peer.threadDetail(w.buyerUser, (done[0] as { id: string }).id);
      expect(detail.summary.lines[0]).toEqual({ label: "공개 가격", value: formatWon(won(SHOWN_WON)) });
      expect(detail.summary.tag).toBe("중고 · 안 맞음");
      expect(detail.summary.lines.at(-1)).toEqual({ label: "상태", value: "안 맞았어요" });
    });

    it("한쪽이 그만(안 팔래)하면 끝남 탭의 이야기가 끝났어요, 기한이 지나도 같다. 이유를 모르는 옛 접힘도 이야기가 끝났어요", async () => {
      const w = await matched();
      await w.market.decline(w.sellErrand);
      expect((await w.dealOf()).failReason).toBe("declined");
      for (const [user, errand] of [[w.sellerUser, w.sellErrand], [w.buyerUser, w.buyErrand]] as const) {
        expect((await w.peer.listThreads(user, "done", undefined)).threads.filter((x) => x.errandId === errand)).toMatchObject([{ status: "closed", kindLabel: "중고 · 이야기 끝" }]);
      }
      const w2 = await matched();
      await t.pool.query("update deals set status = 'failed', fail_reason = null where id = $1", [(await w2.dealOf()).id]); // 이유를 적기 전에 접힌 옛 행
      expect((await w2.peer.listThreads(w2.buyerUser, "done", undefined)).threads.filter((x) => x.errandId === w2.buyErrand)).toMatchObject([{ status: "closed" }]);
      const w3 = await matched();
      await w3.jobs.run(JOBS.confirmTimeout, { dealId: (await w3.dealOf()).id, stage: "seller" });
      expect((await w3.dealOf()).failReason).toBe("expired_seller"); // 누가 안 눌렀는지까지 (DR-111)
      expect((await w3.peer.listThreads(w3.sellerUser, "done", undefined)).threads.filter((x) => x.errandId === w3.sellErrand)).toMatchObject([{ status: "closed" }]);
    });

    it("말은 보는 사람의 눈으로 (mine, theirs, system), 오래된 것부터. 마지막 말이 목록 줄에 온다", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      const thread = (await w.peer.threadByRef("market", deal.id)) as { id: string };
      await w.market.ask(deal.id, "케이스 흠집은 어느 정도예요?");
      await w.market.answer(deal.id, "머리카락 굵기 정도예요.");
      const sellerDetail = await w.peer.threadDetail(w.sellerUser, thread.id);
      const texts = sellerDetail.messages.filter((m) => m.from !== "system").map((m) => [m.from, m.text]);
      expect(texts).toEqual([["theirs", "케이스 흠집은 어느 정도예요?"], ["mine", "머리카락 굵기 정도예요."]]);
      const buyerDetail = await w.peer.threadDetail(w.buyerUser, thread.id);
      expect(buyerDetail.messages.filter((m) => m.from !== "system").map((m) => m.from)).toEqual(["mine", "theirs"]);
      expect(sellerDetail.messages.every((m) => m.id.length > 0 && m.dayLabel.length > 0)).toBe(true);
      const row = (await w.peer.listThreads(w.sellerUser, "live", undefined)).threads.find((x) => x.id === thread.id);
      expect(row?.lastMessage).toMatchObject({ text: sellerDetail.messages[sellerDetail.messages.length - 1]?.text });
    });

    it("내 이야기가 아니면 NOT_FOUND (없는 이야기와 같다). 막은 상대의 이야기는 목록에도 상세에도 없다", async () => {
      const w = await matched();
      const thread = (await w.peer.threadByRef("market", (await w.dealOf()).id)) as { id: string };
      const stranger = await insertUser(t.db);
      await expect(w.peer.threadDetail(stranger, thread.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(w.peer.threadDetail(w.sellerUser, "00000000-0000-7000-8000-000000000000")).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await w.peer.listThreads(stranger, "live", undefined)).threads).toEqual([]);
      await w.peer.block(w.sellerUser, w.buyerUser);
      await expect(w.peer.threadDetail(w.sellerUser, thread.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(w.peer.threadDetail(w.buyerUser, thread.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await w.peer.listThreads(w.sellerUser, "live", undefined)).threads.filter((x) => x.id === thread.id)).toEqual([]);
    });

    it("처음부터 끝까지 목록, 이야기, 스트림 어디에도 최저가, 최고가가 없다 (원 표시 포함)", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      await w.market.ask(deal.id, "상자 있어요?");
      await w.market.answer(deal.id, "네 있어요.");
      const thread = (await w.peer.threadByRef("market", deal.id)) as { id: string };
      const out: unknown[] = [];
      for (const user of [w.sellerUser, w.buyerUser]) {
        out.push(await w.peer.listThreads(user, "live", undefined), await w.peer.listThreads(user, "done", undefined), await w.peer.threadDetail(user, thread.id));
        const ids = (await t.pool.query("select id from peer_lines where thread_id = $1", [thread.id])).rows as { id: string }[];
        for (const line of ids) out.push(await w.peer.streamViewOf(thread.id, user, line.id));
      }
      const text = dump(out);
      for (const secret of [FLOOR_WON, CEILING_WON]) {
        expect(text).not.toContain(won(secret).toString());
        expect(text).not.toContain(formatWon(won(secret)));
        expect(text).not.toContain(String(secret));
      }
      expect(text).toContain(formatWon(won(MIDDLE_WON)));
      // 상대의 user id, 지갑 주소도 없다
      for (const hidden of [w.sellerUser, w.buyerUser]) expect(dump(await w.peer.threadDetail(hidden === w.sellerUser ? w.buyerUser : w.sellerUser, thread.id))).not.toContain(hidden);
    });
  });

  // ------------------------------------------------------------ 대화 속 접힌 줄 (DR-98)
  describe("대화 속 접힌 줄 (DR-98)", () => {
    type Pub = { userId: string; event: { type: string; live?: { errandId: string; state: string; title: string; sub?: string; itemKey?: string; fold?: { status: string; tone?: string }; thumb?: { id: string }; big?: true; foot?: string; checks?: Array<{ state: string; text: string }>; actions?: Array<{ label: string; action: { op?: string } }>; market?: { statusLabel: string } } } };
    const folds = (published: Pub[], userId: string): string[] => published.filter((p) => p.userId === userId && p.event.type === "live_card" && p.event.live?.fold !== undefined && p.event.live.big !== true).map((p) => p.event.live?.fold?.status as string);
    type CardPub = { userId: string; event: { type: string; card?: { itemKey?: string; fold?: { status: string; tone?: string }; market?: { title?: string } } } };
    const cardOf = (published: CardPub[], userId: string) => published.find((p) => p.userId === userId && p.event.type === "confirm_card")?.event.card;

    it("올려 줘, 걸어 둬: 판매는 \"올렸어요 · 보여 줄 가격\", 구매는 점이 있는 \"찾는 중\"으로 매물 id, 구함 id 키로 접힌다", async () => {
      const w = await makeWorld({ open: false });
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.open(w.sellErrand);
      await w.market.open(w.buyErrand);
      await w.market.open(w.sellErrand); // 두 번 눌러도 줄은 한 번
      const sell = published.find((p) => p.userId === w.sellerUser)?.event.live;
      expect(sell).toMatchObject({ errandId: w.sellErrand, state: "done", title: "에어팟 프로 2세대", itemKey: w.listing.id, fold: { status: "올렸어요 · " + formatWon(won(SHOWN_WON)) } });
      const buy = published.find((p) => p.userId === w.buyerUser)?.event.live;
      expect(buy).toMatchObject({ errandId: w.buyErrand, state: "waiting", itemKey: w.want.id, fold: { status: "찾는 중" } });
      expect(published.filter((p) => p.event.type === "live_card")).toHaveLength(2);
      expect(dump(published)).not.toMatch(new RegExp(String(FLOOR_WON) + "|" + String(CEILING_WON)));
    });

    it("이야기 중 -> 팔기로 했어요 -> 돈 맡겼어요 -> 건넸어요 -> 팔았어요, 샀어요 (판매와 구매 줄이 각자 키로)", async () => {
      const w = await makeWorld();
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.runMatch();
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", deal.id);
      await w.market.ask(deal.id, "정품 맞나요?");
      await haggleAgree(w);
      await w.market.publishTalk(thread?.id as string);
      // 판매자는 성사 제안(눌러야 할 확인 카드)이 와 있어 이야기 줄을 받지 않는다 (그 카드가 가려지지 않게). 구매자는 받는다
      expect(folds(published, w.sellerUser)).toEqual([]);
      expect(folds(published, w.buyerUser)).toEqual(["꽃용이와 이야기 중"]);
      // 성사 카드는 크게, 같은 물건 키를 싣는다 (옛 줄은 앱이 뺀다)
      expect(cardOf(published as unknown as CardPub[], w.sellerUser)).toMatchObject({ itemKey: w.listing.id, fold: { status: "지난 확인" } });
      published.length = 0;
      await w.market.agree(w.sellErrand);
      expect(folds(published, w.sellerUser)).toEqual([expect.stringMatching(/^팔기로 했어요 · /)]);
      expect(published.find((p) => p.userId === w.sellerUser && p.event.live?.fold !== undefined)?.event.live?.fold).toMatchObject({ deal: true });
      expect(cardOf(published as unknown as CardPub[], w.buyerUser)).toMatchObject({ itemKey: w.want.id, fold: { status: "지난 확인", deal: true } });
      // 늦게 온 이야기 줄은 거래 줄을 되돌리지 않는다
      published.length = 0;
      await w.market.publishTalk(thread?.id as string);
      expect(published).toEqual([]);
      await w.payBuyer();
      const funded = "돈 맡겼어요 · 12월 4일(금) 합정";
      expect(folds(published, w.sellerUser)).toEqual([funded]);
      expect(folds(published, w.buyerUser)).toEqual(["사기로 했어요 · 12월 4일(금) 오후 7:00", funded]); // 살래를 누른 뒤, 돈 맡긴 뒤 (DR-103)
      published.length = 0;
      await w.market.handed(w.sellerUser, deal.id);
      expect(folds(published, w.sellerUser)).toEqual(["건넸어요 · 3일 뒤 들어와요"]);
      expect(folds(published, w.buyerUser)).toEqual([]); // 구매자는 줄이 아니라 큰 카드 (받았어)
      expect(published.find((p) => p.userId === w.buyerUser && p.event.live?.big === true)?.event.live?.actions?.map((a) => a.label)).toEqual(["받았어", "못 받았어"]);
      published.length = 0;
      await w.market.received(w.buyerUser, deal.id);
      expect(folds(published, w.buyerUser)).toEqual(["샀어요 · " + formatWon(won(MIDDLE_WON))]); // 받았어 뒤 바로 접힌다 (DR-103)
      expect(published.find((p) => p.userId === w.buyerUser)?.event.live?.fold?.tone).toBe("good");
      w.setNow(T0 + HOLD_MS);
      published.length = 0;
      await w.jobs.run(JOBS.release, { dealId: deal.id });
      expect(cardOf(published as unknown as CardPub[], w.sellerUser)).toMatchObject({ itemKey: w.listing.id, fold: { status: "팔았어요 · " + formatWon(won(MIDDLE_WON)), tone: "good", deal: true }, title: "에어팟 프로 2세대" });
      expect(cardOf(published as unknown as CardPub[], w.buyerUser)).toMatchObject({ itemKey: w.want.id, fold: { status: "샀어요 · " + formatWon(won(MIDDLE_WON)), tone: "good" } });
    });

    it("내렸어요, 그만 찾기로 했어요, 그리고 매물 줄에는 매물 사진 한 장이 같이 간다 (DR-103)", async () => {
      const w = await makeWorld({ open: false });
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.open(w.sellErrand);
      await w.market.open(w.buyErrand);
      const sellLine = published.find((p) => p.userId === w.sellerUser)?.event.live;
      const wantLine = published.find((p) => p.userId === w.buyerUser)?.event.live;
      expect(sellLine?.thumb?.id).toBe(w.photo?.id); // 같은 물건은 같은 그림
      expect(wantLine?.thumb).toBeUndefined(); // 구함은 사진이 없다 (tag 아이콘 상자)
      published.length = 0;
      await w.market.withdrawListing(w.sellerUser, w.listing.id);
      await w.market.withdrawWant(w.buyerUser, w.want.id);
      expect(folds(published, w.sellerUser)).toEqual(["내렸어요"]);
      expect(folds(published, w.buyerUser)).toEqual(["그만 찾기로 했어요"]);
      expect(published.find((p) => p.userId === w.sellerUser)?.event.live?.thumb?.id).toBe(w.photo?.id);
    });

    it("만나는 날 0시(KST)에 판매자 큰 카드(건넸어)와 사는 쪽 기다림 카드를 보낸다 (돈 맡겨 둔 거래만, DR-103)", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const job = w.jobs.enqueued.find((j) => j.name === JOBS.dealDay);
      expect(job?.runAt?.getTime()).toBe(Date.UTC(2026, 11, 3, 15, 0, 0)); // 12월 4일 0시 KST (T0 이후라 그대로)
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      w.setNow(Date.UTC(2026, 11, 3, 15, 0, 5));
      await w.jobs.run(JOBS.dealDay, { dealId: deal.id });
      const seller = published.find((p) => p.userId === w.sellerUser)?.event.live;
      expect(seller).toMatchObject({ big: true, state: "waiting", title: "오늘 오후 7:00, 합정", itemKey: w.listing.id, foot: "건네고 3일이 지나면 돈이 들어와요", market: { statusLabel: "오늘" } });
      expect(seller?.sub).toBe("에어팟 프로 2세대, " + formatWon(won(MIDDLE_WON)));
      expect(seller?.checks).toEqual([{ state: "pass", text: "돈 맡겨 둠 (마루 체인)" }, { state: "wait", text: "만나서 건네면 눌러 주세요" }]);
      // "못 만났어"는 글자 버튼, 시트를 여는 open (Y-40, DR-107). 서버를 부르지 않는다
      expect(seller?.actions).toEqual([{ label: "건넸어", action: { do: "market", op: "handed", dealId: deal.id } }, { label: "못 만났어", action: { do: "open", to: "market/not-met/[id]", id: deal.id } }]);
      expect(seller?.thumb?.id).toBe(w.photo?.id);
      const buyer = published.find((p) => p.userId === w.buyerUser)?.event.live;
      expect(buyer).toMatchObject({ big: true, itemKey: w.want.id });
      expect(buyer?.actions?.map((a) => a.label)).toEqual(["받았어", "못 받았어"]); // 만나는 날 0시부터 두 버튼 (건네기 전 못 받았어는 서버가 표시만 한다)
      expect(buyer?.checks?.map((c) => c.text)).toEqual(["돈 맡겨 둠 (마루 체인)", "받으면 알려 주세요"]);
      // 건네기 전에 받았어를 눌렀을 때 버튼 아래 줄에 쓸 판매자 용이 이름이 사는 쪽 카드에 실린다 (DR-106). 판매자 카드에는 없다
      expect((buyer?.market as { peerName?: string } | undefined)?.peerName).toBe("꽃용이");
      expect((seller?.market as { peerName?: string } | undefined)?.peerName).toBeUndefined();
      // 건넨 뒤나 다른 상태에서는 다시 보내지 않는다
      published.length = 0;
      await w.market.handed(w.sellerUser, deal.id);
      published.length = 0;
      await w.jobs.run(JOBS.dealDay, { dealId: deal.id });
      expect(published).toEqual([]);
    });

    it("결제 서명 단계(consent_used)에서는 사기로 했어요 줄을 보내지 않는다: 취소, 막힘으로 카드가 되돌아와도 가려지지 않는다 (DR-103)", async () => {
      const w = await agreed();
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.errands.applyEvent(w.buyErrand, { type: "consent_used", source: "user" });
      expect(folds(published, w.buyerUser)).toEqual([]);
      await w.errands.applyEvent(w.buyErrand, { type: "failed", source: "user", code: "VALIDATION" }); // 서명 취소
      expect(folds(published, w.buyerUser)).toEqual([]);
    });

    it("거래 날 카드는 보내기 직전의 거래 상태로 고른다: 그 사이 건넸어가 눌렸으면 판매자 카드는 없고 사는 쪽은 건넨 줄과 두 버튼 (DR-103)", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const stale = await (w.market as unknown as { ctx(d: typeof deal): Promise<unknown> }).ctx(deal); // funded로 읽어 둔 값
      await w.market.handed(w.sellerUser, deal.id);
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      const day = (w.market as unknown as { publishDealDay(c: unknown, s: "seller" | "buyer"): Promise<void> }).publishDealDay.bind(w.market);
      await day(stale, "seller");
      expect(published).toEqual([]);
      await day(stale, "buyer");
      const buyer = published.find((p) => p.userId === w.buyerUser)?.event.live;
      expect(buyer?.checks?.map((c) => c.text)).toEqual(["돈 맡겨 둠 (마루 체인)", "판매자가 건넸어요", "받으면 알려 주세요"]);
      expect(buyer?.actions?.map((a) => a.label)).toEqual(["받았어", "못 받았어"]);
    });

    it("대화 기록의 매물 사진 주소는 읽을 때 새로 서명한다 (진행 카드 thumb, 확인 카드 사진, DR-103)", async () => {
      const w = await makeWorld();
      const fresh = (await w.market.mine(w.sellerUser)).listings[0]?.photos[0];
      const stale = { id: fresh?.id as string, url: "https://old.test/expired", w: 1, h: 1 };
      const live = await w.market.resignPhotoUrls({ type: "live_card", live: { errandId: "e", state: "done", icon: "tag", title: "t", thumb: stale } } as never);
      expect((live as { live: { thumb: { url: string } } }).live.thumb.url).toBe(fresh?.url);
      const card = await w.market.resignPhotoUrls({ type: "confirm_card", card: { errandId: "e", market: { photos: [stale] } } } as never);
      expect((card as { card: { market: { photos: Array<{ url: string }> } } }).card.market.photos[0]?.url).toBe(fresh?.url);
    });

    it("별점은 서버가 기억한다: 매기면 바로 줄이 되고, 3일 안에 안 매기면 줄 끝에 별점 남기기 (DR-103)", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      await w.market.handed(w.sellerUser, deal.id);
      await w.market.received(w.buyerUser, deal.id);
      w.setNow(T0 + HOLD_MS);
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.jobs.run(JOBS.release, { dealId: deal.id });
      const nudge = w.jobs.enqueued.find((j) => j.name === JOBS.rateNudge);
      expect(nudge?.runAt?.getTime()).toBe(T0 + HOLD_MS + RATE_NUDGE_MS);
      expect((await w.market.getDeal(w.buyerUser, deal.id)).myRating).toBeUndefined();
      expect((await w.market.getDeal(w.buyerUser, deal.id)).rateFor).toBe("꽃용이와 거래는 어땠어요?");
      published.length = 0;
      await w.market.rate(w.buyerUser, deal.id, 5);
      await w.market.rate(w.buyerUser, deal.id, 4); // 이미 매겼어도 같은 줄을 다시 보낸다 (카드가 크게 굳지 않게)
      const bought = "샀어요 · " + formatWon(won(MIDDLE_WON));
      expect(folds(published, w.buyerUser)).toEqual([bought, bought]);
      expect((await w.market.getDeal(w.buyerUser, deal.id)).myRating).toBe(5);
      published.length = 0;
      await w.jobs.run(JOBS.rateNudge, { dealId: deal.id });
      expect(folds(published, w.buyerUser)).toEqual([]); // 이미 매겼다
      expect(folds(published, w.sellerUser)).toEqual(["팔았어요 · " + formatWon(won(MIDDLE_WON)) + " · 별점 남기기"]);
      published.length = 0;
      await w.market.rate(w.sellerUser, deal.id, 3);
      expect(folds(published, w.sellerUser)).toEqual(["팔았어요 · " + formatWon(won(MIDDLE_WON))]); // 상세에서 매겨도 같은 줄 (남기기가 없어진다)
    });

    it("안 팔래는 판매 쪽 줄이 \"안 팔기로 했어요\", 구매 쪽 안 살래는 \"안 사기로 했어요\", 확인 시간이 지나면 확인하던 쪽이 \"지난 확인\"", async () => {
      const w = await matched();
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.decline(w.sellErrand);
      expect(folds(published, w.sellerUser)).toEqual(["안 팔기로 했어요"]);
      expect(folds(published, w.buyerUser)).toEqual(["꽃용이와 이야기 끝"]);

      const w2 = await agreed();
      const published2: Pub[] = [];
      w2.emitter.on(EVENTS.chatPublish, (e: Pub) => published2.push(e));
      await w2.market.decline(w2.buyErrand);
      expect(folds(published2, w2.buyerUser)).toEqual(["안 사기로 했어요"]);
      expect(folds(published2, w2.sellerUser)).toEqual(["별용이와 이야기 끝 · 안 맞았어요"]); // 구매자가 거래를 놓쳤다

      const w3 = await matched();
      const published3: Pub[] = [];
      w3.emitter.on(EVENTS.chatPublish, (e: Pub) => published3.push(e));
      await w3.jobs.run(JOBS.confirmTimeout, { dealId: (await w3.dealOf()).id, stage: "seller" });
      expect(folds(published3, w3.sellerUser)).toEqual(["지난 확인"]);
      expect(folds(published3, w3.buyerUser)).toEqual(["꽃용이와 이야기 끝"]);
    });

    it("성사 제안이 와 있는 동안 판매자에게 이야기 줄을 보내지 않고, 구매자에게는 보낸다 (확인 카드가 가려지지 않는다)", async () => {
      const w = await matched();
      const deal = await w.dealOf();
      const thread = await w.peer.threadByRef("market", deal.id);
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.ask(deal.id, "정품 맞나요?");
      await w.market.publishTalk(thread?.id as string);
      expect(folds(published, w.sellerUser)).toEqual([]);
      expect(folds(published, w.buyerUser)).toEqual(["꽃용이와 이야기 중"]);
    });

    it("시간이 안 맞아 접히면 \"안 맞았어요\", 구매자 결제 시간이 지나면 판매자 줄도 \"안 맞았어요\"", async () => {
      const w = await talking({ slots: ["2026-12-03T01:00:00.000Z"] }); // 확인과 결제 시간을 못 주는 만날 시각
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await haggleAgree(w); // 합의 때 만날 시각을 고르다 접힌다
      expect(folds(published, w.sellerUser)).toEqual(["꽃용이와 이야기 끝 · 안 맞았어요"].map((t) => t.replace("꽃용이", "별용이")));

      const w2 = await agreed();
      const published2: Pub[] = [];
      w2.emitter.on(EVENTS.chatPublish, (e: Pub) => published2.push(e));
      await w2.jobs.run(JOBS.confirmTimeout, { dealId: (await w2.dealOf()).id, stage: "buyer" });
      expect(folds(published2, w2.buyerUser)).toEqual(["지난 확인"]);
      expect(folds(published2, w2.sellerUser)).toEqual(["별용이와 이야기 끝 · 안 맞았어요"]);
    });

    it("거래 없이 안 팔래가 눌려도 누른 쪽 줄을 보낸다 (눌린 카드가 크게 남지 않게)", async () => {
      const w = await makeWorld({ open: false });
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.decline(w.sellErrand);
      expect(published.map((p) => p.event.live)).toMatchObject([{ itemKey: w.listing.id, fold: { status: "안 팔기로 했어요" } }]);
    });

    it("이의는 \"확인 중\", 환불은 \"환불됐어요\" (양쪽)", async () => {
      const w = await funded();
      const id = (await w.dealOf()).id;
      await w.market.handed(w.sellerUser, id);
      const published: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => published.push(e));
      await w.market.dispute(w.buyerUser, id, { reason: "broken" });
      expect(folds(published, w.sellerUser)).toEqual(["확인 중"]);
      expect(folds(published, w.buyerUser)).toEqual(["확인 중"]);
      published.length = 0;
      await w.market.resolve(id, false, "admin");
      expect(folds(published, w.sellerUser)).toEqual(["환불됐어요"]);
      expect(folds(published, w.buyerUser)).toEqual(["환불됐어요"]);
    });
  });

  // ------------------------------------------------------------ 작업 등록
  describe("작업", () => {
    it("deal.* 작업은 재시도 0으로 등록되고, 짝 찾기는 1분마다 돈다", async () => {
      const w = await makeWorld({ open: false });
      for (const name of [JOBS.confirmTimeout, JOBS.remind, JOBS.shipBy, JOBS.autoReceive, JOBS.release]) {
        expect(name.startsWith("deal.")).toBe(true);
        expect(w.jobs.options.get(name)?.retryLimit).toBe(0);
      }
      expect(w.jobs.options.get(JOBS.match)?.cron).toBe("* * * * *");
      expect(w.jobs.options.get(JOBS.refundUnopened)?.retryLimit).toBe(0);
      expect(JOBS.refundUnopened.startsWith("deal.")).toBe(true);
      expect(w.jobs.options.get(JOBS.reconcile)?.cron).toBe("*/5 * * * *");
      expect(w.jobs.options.get(JOBS.haggleSweep)?.cron).toBe("* * * * *");
      expect(w.jobs.options.get(JOBS.photoCleanup)?.cron).toBeDefined();
    });
  });

  // ------------------------------------------------------------ 판매자 못 만났어 (Y-40)
  describe("판매자 못 만났어: 다시 잡기, 거래 접기", () => {
    const SLOT2 = "2026-12-06T10:00:00.000Z"; // 19:00 KST, 이틀 뒤
    const SLOT2_MS = Date.parse(SLOT2);
    type Pub = { userId: string; event: { type: string; text?: string; live?: { fold?: { status: string }; big?: boolean; actions?: Array<{ label: string }>; state?: string } } };
    const capture = (w: World): Pub[] => {
      const out: Pub[] = [];
      w.emitter.on(EVENTS.chatPublish, (e: Pub) => out.push(e));
      return out;
    };
    const folds = (pubs: Pub[], userId: string): string[] => pubs.filter((p) => p.userId === userId && p.event.type === "live_card" && p.event.live?.fold !== undefined && p.event.live.big !== true).map((p) => p.event.live?.fold?.status as string);
    const says = (pubs: Pub[], userId: string): string[] => pubs.filter((p) => p.userId === userId && p.event.type === "say").map((p) => p.event.text as string);

    type Act = { label: string; action?: { do: string; to?: string; id?: string } };
    const bigActions = (pubs: Pub[], userId: string): Act[] | undefined => pubs.filter((p) => p.userId === userId && p.event.type === "live_card" && p.event.live?.big === true).at(-1)?.event.live?.actions as Act[] | undefined;

    it("판매자 거래 날 카드에만 못 만났어 글자 버튼 (시트를 여는 open, DR-107). 구매자 카드에는 없다", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      w.setNow(SLOT_MS - 2 * HOUR);
      await w.jobs.run(JOBS.dealDay, { dealId: deal.id });
      expect(bigActions(pubs, w.sellerUser)?.map((a) => a.label)).toEqual(["건넸어", "못 만났어"]);
      expect(bigActions(pubs, w.sellerUser)?.[1]?.action).toEqual({ do: "open", to: "market/not-met/[id]", id: deal.id });
      expect(bigActions(pubs, w.buyerUser)?.map((a) => a.label)).toEqual(["받았어", "못 받았어"]);
      // 그 시트의 경로가 받는 상태와 같다: 이 카드가 뜬 시각(만나는 날, 건넬 기한 전, funded)에 판매자의 not-met이 받아진다
      const view = await w.market.notMet(w.sellerUser, deal.id, "cancel", 0);
      expect(view.status).toBe("refunded");
    });

    it("건넨 뒤에는 판매자 카드가 없고 사는 쪽 카드에도 못 만났어가 없다", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      w.setNow(SLOT_MS - 2 * HOUR);
      await w.market.handed(w.sellerUser, deal.id);
      await w.jobs.run(JOBS.dealDay, { dealId: deal.id });
      expect(bigActions(pubs, w.sellerUser)).toBeUndefined();
      expect(bigActions(pubs, w.buyerUser)?.map((a) => a.label)).not.toContain("못 만났어");
    });

    it("배포된 에스크로가 못 만났어를 모르면(옛 컨트랙트) 판매자 카드에 버튼을 싣지 않는다 (건넸어만)", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      w.escrow.supportsNotMet = false;
      w.setNow(SLOT_MS - 2 * HOUR);
      await w.jobs.run(JOBS.dealDay, { dealId: deal.id });
      expect(bigActions(pubs, w.sellerUser)?.map((a) => a.label)).toEqual(["건넸어"]);
    });

    it("다시 잡기: 새 날이 있으면 체인 reschedule(새 약속 + 1시간), DB 약속과 기한, 작업 다시 걸기, 돈은 그대로 funded", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const pubs = capture(w);
      const deal = await w.dealOf();
      const ref = errandRefToBytes32(w.buyErrand);
      w.setNow(SLOT_MS + 30 * 60_000);
      const view = await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect(view.status).toBe("funded");
      const after = await w.dealOf();
      expect(after.status).toBe("funded");
      expect(after.meetAt?.getTime()).toBe(SLOT2_MS);
      expect(after.shipBy?.getTime()).toBe(SLOT2_MS + SHIP_GRACE_MS);
      expect(after.rescheduleCount).toBe(1);
      expect(after.notMetAt).toBeNull();
      const call = w.escrow.calls.find((c) => c.fn === "reschedule");
      expect(call).toEqual({ fn: "reschedule", ref, newShipBy: (SLOT2_MS + SHIP_GRACE_MS) / 1000 });
      expect(w.escrow.state.get(ref)).toBe(1);
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
      // 작업은 새 약속으로 다시 걸린다 (키에 횟수)
      const keys = w.jobs.enqueued.filter((j) => j.key === "deal:" + deal.id + ":r1").map((j) => j.name).sort();
      expect(keys).toEqual([JOBS.dealDay, JOBS.meetNow, JOBS.remind, JOBS.shipBy].sort());
      expect(w.jobs.enqueued.find((j) => j.name === JOBS.remind && j.key.endsWith(":r1"))?.runAt?.getTime()).toBe(SLOT2_MS - 30 * 60_000);
      expect(w.jobs.enqueued.find((j) => j.name === JOBS.shipBy && j.key.endsWith(":r1"))?.runAt?.getTime()).toBe(SLOT2_MS + SHIP_GRACE_MS + 1000);
      // 판매자 대화: 용이 말과 새 날 줄, 구매자: 새 날 줄과 푸시
      expect(says(pubs, w.sellerUser)).toEqual(["별용이와 새 날을 맞춰 볼게용."]);
      expect(folds(pubs, w.sellerUser).at(-1)).toContain("돈 맡겼어요");
      expect(folds(pubs, w.buyerUser).at(-1)).toContain("돈 맡겼어요");
      // 새 날 잡힘 푸시는 양쪽, 정본 글 (DR-108): "새 날이 잡혔어요 / {날짜} {시각}, {곳}"
      const newDate = { title: "새 날이 잡혔어요", body: formatKstDayTime(SLOT2_MS) + ", " + ((await w.dealOf()).place ?? w.listing.area) };
      expect(w.push.sent.find((p) => p.userId === w.buyerUser && p.key.endsWith(":rescheduled:r1"))).toMatchObject(newDate);
      expect(w.push.sent.find((p) => p.userId === w.sellerUser && p.key.endsWith(":rescheduled:seller:r1"))).toMatchObject(newDate);
    });

    it("옛 약속의 shipBy 작업은 새 기한 전에는 환불하지 않는다, 새 약속의 remind는 한 번만 가고 옛 remind는 건너뛴다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000); // 옛 기한이 지났다
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      expect((await w.dealOf()).status).toBe("funded");
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
      const before = w.push.sent.length;
      await w.jobs.run(JOBS.remind, { dealId: deal.id }); // 옛 약속의 작업 (round 없음)
      await w.jobs.run(JOBS.meetNow, { dealId: deal.id });
      expect(w.push.sent).toHaveLength(before);
      w.setNow(SLOT2_MS - 30 * 60_000);
      await w.jobs.run(JOBS.remind, { dealId: deal.id, round: 1 });
      expect(w.push.sent.filter((p) => p.key.includes(":soon:") && p.key.endsWith(":r1"))).toHaveLength(2);
      // 새 기한이 지나면 노쇼 환불은 그대로 된다
      w.setNow(SLOT2_MS + SHIP_GRACE_MS + 1000);
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      expect((await w.dealOf()).status).toBe("refunded");
    });

    it("같은 누름이 다시 와도 두 번 잡지 않는다, 두 번 잡은 뒤 세 번째는 MARKET_RESCHEDULE_LIMIT (거래 접기는 된다)", async () => {
      const slot3 = "2026-12-08T10:00:00.000Z";
      const slot4 = "2026-12-10T10:00:00.000Z";
      const w = await funded({ slots: [SLOT, SLOT2, slot3, slot4] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      // 같은 누름이 다시 왔다 (아직 round 0을 보고 있다): 서버는 이미 1이라 아무것도 하지 않고 지금 거래를 돌려준다
      const again = await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect(again.rescheduleCount).toBe(1);
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule")).toHaveLength(1);
      expect((await w.dealOf()).rescheduleCount).toBe(1);
      w.setNow(SLOT2_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 1);
      expect((await w.dealOf()).rescheduleCount).toBe(2);
      expect((await w.dealOf()).meetAt?.getTime()).toBe(Date.parse(slot3));
      w.setNow(Date.parse(slot3) + 30 * 60_000);
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 2)).rejects.toMatchObject({ code: "MARKET_RESCHEDULE_LIMIT" });
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule")).toHaveLength(2);
      expect((await w.dealOf()).status).toBe("funded");
      await w.market.notMet(w.sellerUser, deal.id, "cancel", 2);
      expect((await w.dealOf()).status).toBe("refunded");
    });

    it("새 날이 없으면 기다린다: 못 만남 표시, 용이 말과 이야기 중 줄(양쪽), 48시간 작업, 노쇼 환불은 하지 않는다, 같은 누름은 한 번", async () => {
      const w = await funded(); // 매물 시간은 SLOT 하나뿐이라 새 날이 없다
      const pubs = capture(w);
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      const view = await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect(view.status).toBe("funded");
      const waiting = await w.dealOf();
      expect(waiting.notMetAt?.getTime()).toBe(SLOT_MS + 30 * 60_000);
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("reschedule");
      expect(says(pubs, w.sellerUser)).toEqual(["별용이와 새 날을 맞춰 볼게용."]);
      // DR-108: 대화 줄 "새 날 맞추는 중 · {상대}", 구매자 푸시 "{판매자 용이}가 못 만났다고 했어요 / {내 용이}가 새 날을 맞춰 볼게용. 맡긴 {금액}은 그대로예요"
      expect(folds(pubs, w.sellerUser).at(-1)).toBe("새 날 맞추는 중 · 별용이");
      expect(folds(pubs, w.buyerUser).at(-1)).toBe("새 날 맞추는 중 · 꽃용이");
      expect(w.push.sent.filter((p) => p.key.includes(":notmet:")).map((p) => p.userId)).toEqual([w.buyerUser]);
      expect(w.push.sent.find((p) => p.key.includes(":notmet:"))).toMatchObject({ title: "꽃용이가 못 만났다고 했어요", body: "별용이가 새 날을 맞춰 볼게용. 맡긴 " + formatWon(waiting.price as bigint) + "은 그대로예요" });
      const expire = w.jobs.enqueued.find((j) => j.name === JOBS.notMetExpire);
      expect(expire?.runAt?.getTime()).toBe(SLOT_MS + 30 * 60_000 + NOT_MET_WINDOW_MS);
      expect(w.jobs.options.get(JOBS.notMetExpire)?.retryLimit).toBe(0);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect(w.jobs.enqueued.filter((j) => j.name === JOBS.notMetExpire)).toHaveLength(1);
      expect(says(pubs, w.sellerUser)).toHaveLength(1);
      // 기다리는 동안 건넬 기한 작업과 거래 날 카드는 아무것도 하지 않는다
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      await w.jobs.run(JOBS.dealDay, { dealId: deal.id });
      expect((await w.dealOf()).status).toBe("funded");
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
      expect((await w.dealOf()).noShow).toBe(false);
    });

    it("못 만남 표시 뒤 이름 읽기나 줄 보내기가 실패해도 48시간 작업은 이미 걸려 있다", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      const spy = vi.spyOn(w.peer, "peerView").mockRejectedValue(new Error("DB 실패"));
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toThrow("DB 실패");
      spy.mockRestore();
      expect((await w.dealOf()).notMetAt).not.toBeNull();
      expect(w.jobs.enqueued.filter((j) => j.name === JOBS.notMetExpire)).toHaveLength(1);
    });

    it("48시간 안에 새 날이 안 잡히면 notMetExpire가 접고 구매자에게 환불 (노쇼 기록 없음), 48시간 전이면 아무것도 하지 않는다", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      const at = SLOT_MS + 30 * 60_000;
      w.setNow(at);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      w.setNow(at + NOT_MET_WINDOW_MS - 1000);
      await w.jobs.run(JOBS.notMetExpire, { dealId: deal.id });
      expect((await w.dealOf()).status).toBe("funded");
      w.setNow(at + NOT_MET_WINDOW_MS);
      await w.jobs.run(JOBS.notMetExpire, { dealId: deal.id });
      const done = await w.dealOf();
      expect(done.status).toBe("refunded");
      expect(done.noShow).toBe(false);
      expect(w.escrow.calls.at(-1)?.fn).toBe("cancelBySeller");
      const won = formatWon(done.price as bigint);
      expect(folds(pubs, w.sellerUser).at(-1)).toBe("거래를 접었어요 · 돌려줬어요");
      expect(folds(pubs, w.buyerUser).at(-1)).toBe("환불됐어요 · " + won);
      // DR-108 양쪽 푸시 (48시간 지남)
      expect(w.push.sent.find((p) => p.userId === w.buyerUser && p.kind === "deal_refunded")).toMatchObject({ title: "새 날이 안 잡혀 거래를 접었어요", body: won + "을 돌려받았어요" });
      expect(w.push.sent.find((p) => p.userId === w.sellerUser && p.kind === "deal_refunded")).toMatchObject({ title: "새 날이 안 잡혀 거래를 접었어요", body: "별용이에게 " + won + "을 돌려줬어요" });
      expect((await w.market.reputation(w.sellerUser)).noShows).toBe(0);
      await w.jobs.run(JOBS.notMetExpire, { dealId: deal.id });
      expect(w.escrow.calls.filter((c) => c.fn === "cancelBySeller")).toHaveLength(1);
    });

    it("기다리는 중 새 날이 잡히기 전에 reconcile 점검도 48시간이 지나면 접는다 (작업이 못 돌았을 때)", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const at = SLOT_MS + 30 * 60_000;
      w.setNow(at);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      w.setNow(at + NOT_MET_WINDOW_MS + 1000);
      await w.market.runReconcile();
      expect((await w.dealOf()).status).toBe("refunded");
      expect(w.escrow.calls.at(-1)?.fn).toBe("cancelBySeller");
    });

    it("기다리는 중에 판매자가 다시 누르면(새 날이 생겼으면) 잡힌다, 없으면 그대로", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect((await w.dealOf()).notMetAt).not.toBeNull();
      await t.pool.query("update listings set slots_json = $2::jsonb where id = $1", [w.listing.id, JSON.stringify([SLOT, SLOT2])]);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      const after = await w.dealOf();
      expect(after.notMetAt).toBeNull();
      expect(after.meetAt?.getTime()).toBe(SLOT2_MS);
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule")).toHaveLength(1);
    });

    it("거래 접기: 서버가 cancelBySeller, DB refunded, 판매자 줄 거래를 접었어요 · 돌려줬어요, 구매자 푸시, 구하기와 매물은 닫힌다, 같은 누름은 한 번", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      const view = await w.market.notMet(w.sellerUser, deal.id, "cancel", 0);
      expect(view.status).toBe("refunded");
      const after = await w.dealOf();
      expect(after.status).toBe("refunded");
      expect(after.noShow).toBe(false);
      expect(w.escrow.calls.at(-1)).toEqual({ fn: "cancelBySeller", ref: errandRefToBytes32(w.buyErrand) });
      expect(folds(pubs, w.sellerUser).at(-1)).toBe("거래를 접었어요 · 돌려줬어요");
      expect(folds(pubs, w.buyerUser).at(-1)).toBe("환불됐어요 · " + formatWon(after.price as bigint));
      expect(w.push.sent.filter((p) => p.kind === "deal_refunded").map((p) => p.userId)).toEqual([w.buyerUser]);
      // DR-108 구매자 푸시 (거래 접기)
      expect(w.push.sent.find((p) => p.kind === "deal_refunded")).toMatchObject({ title: "거래가 접혔어요", body: formatWon(after.price as bigint) + "을 돌려받았어요" });
      expect((await w.market.reputation(w.sellerUser)).noShows).toBe(0);
      await w.market.notMet(w.sellerUser, deal.id, "cancel", 0);
      expect(w.escrow.calls.filter((c) => c.fn === "cancelBySeller")).toHaveLength(1);
      // 기한이 지난 뒤 shipBy 작업이 와도 다시 환불하지 않는다
      w.setNow(SLOT_MS + 5 * HOUR);
      await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("refundUnshipped");
    });

    it("기다리는 중에 거래 접기를 눌러도 된다", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      await w.market.notMet(w.sellerUser, deal.id, "cancel", 0);
      expect((await w.dealOf()).status).toBe("refunded");
    });

    it("판매자만, funded일 때만: 구매자와 남은 FORBIDDEN, 건넨 뒤와 접힌 거래는 MARKET_DEAL_EXPIRED, 체인은 아무것도 받지 않는다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      const before = w.escrow.calls.length;
      await expect(w.market.notMet(w.buyerUser, deal.id, "cancel", 0)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(w.market.notMet(w.buyerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(w.market.notMet(await insertUser(t.db), deal.id, "cancel", 0)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(w.escrow.calls).toHaveLength(before);
      await w.market.handed(w.sellerUser, deal.id);
      await expect(w.market.notMet(w.sellerUser, deal.id, "cancel", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      const w2 = await agreed();
      await expect(w2.market.notMet(w2.sellerUser, (await w2.dealOf()).id, "cancel", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
    });

    it("체인이 거절하면 거래는 그대로, 오류가 가고, 자동으로 다시 보내지 않는다. 사람이 다시 누르면 된다 (취소, 다시 잡기)", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 WrongState");
      await expect(w.market.notMet(w.sellerUser, deal.id, "cancel", 0)).rejects.toMatchObject({ code: "INTERNAL" });
      const kept = await w.dealOf();
      expect(kept.status).toBe("funded");
      expect(kept.sellerCancelAt).toBeNull();
      expect(w.escrow.attempts).toBe(2); // 열기 + 접기 한 번, 다시 보내지 않았다
      w.escrow.failNext = new AppError("INTERNAL", "에스크로 BadTerms");
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "INTERNAL" });
      const still = await w.dealOf();
      expect(still.status).toBe("funded");
      expect(still.rescheduleCount).toBe(0);
      expect(still.notMetAt).toBeNull();
      expect(still.meetAt?.getTime()).toBe(SLOT_MS);
      await w.market.runReconcile(); // 점검이 돌아도 다시 보내지 않는다
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule" || c.fn === "cancelBySeller")).toHaveLength(0);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect((await w.dealOf()).rescheduleCount).toBe(1);
    });

    it("접기 결과를 몰라도(unknown) 같은 호출을 다시 보내지 않고, 체인이 환불로 올라가 있으면 판매자가 접은 환불로 맞춘다", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      w.escrow.unknownNext = { applied: true };
      const view = await w.market.notMet(w.sellerUser, deal.id, "cancel", 0);
      expect(view.status).toBe("funded");
      expect(w.escrow.attempts).toBe(2);
      expect((await w.dealOf()).sellerCancelAt).not.toBeNull();
      await w.jobs.run(JOBS.reconcile, {});
      const after = await w.dealOf();
      expect(after.status).toBe("refunded");
      expect(after.noShow).toBe(false);
      expect(folds(pubs, w.sellerUser).at(-1)).toBe("거래를 접었어요 · 돌려줬어요");
      // 점검(reconcile)이 같은 호출을 다시 보내지 않았다 (이 거래에 대해 보낸 호출은 열기뿐, 접기는 알 수 없음으로 기록되지 않았다)
      const ref = errandRefToBytes32(w.buyErrand);
      expect(w.escrow.calls.filter((c) => c.fn !== "open" && "ref" in c && c.ref === ref)).toEqual([]);
    });

    it("새 날 잡기 결과를 몰라도(unknown) DB는 그대로, 다시 누르면 체인 기한을 읽어 중복으로 보내지 않고 DB만 맞춘다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      w.escrow.unknownNext = { applied: true };
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "INTERNAL" });
      expect((await w.dealOf()).rescheduleCount).toBe(0);
      expect(w.escrow.rescheduleCount.get(errandRefToBytes32(w.buyErrand))).toBe(1);
      // 체인이 앞서 있는 것은 맞추기(align)가 따라간다
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      const after = await w.dealOf();
      expect(after.rescheduleCount).toBe(1);
      expect(after.meetAt?.getTime()).toBe(SLOT2_MS);
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule")).toHaveLength(0); // 가짜는 unknown 호출을 calls에 쌓지 않는다. 같은 호출을 다시 보내지 않았다
      expect(w.escrow.rescheduleCount.get(errandRefToBytes32(w.buyErrand))).toBe(1);
    });

    it("못 만났다고 해 놓고 건넸어를 누르면 기다림 표시가 지워진다", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      await w.market.handed(w.sellerUser, deal.id);
      const after = await w.dealOf();
      expect(after.status).toBe("handed");
      expect(after.notMetAt).toBeNull();
      await w.jobs.run(JOBS.notMetExpire, { dealId: deal.id });
      expect((await w.dealOf()).status).toBe("handed");
    });

    it("구매자가 먼저 못 받았어를 눌렀어도 새 날이 잡히면 그 표시가 지워져, 새 날 건넸어가 자동 이의로 이어지지 않는다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notReceived(w.buyerUser, deal.id);
      expect((await w.dealOf()).notReceivedAt).not.toBeNull();
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      expect((await w.dealOf()).notReceivedAt).toBeNull();
      w.setNow(SLOT2_MS + 10 * 60_000);
      await w.market.handed(w.sellerUser, deal.id);
      expect((await w.dealOf()).status).toBe("handed");
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("dispute");
    });

    it("기다리는 표시(markNotMet)도 구매자의 먼저 눌린 못 받았어를 지운다, 서로 다른 말은 운영 알림으로 남는다", async () => {
      const alerts: string[] = [];
      const spy = vi.spyOn(Logger.prototype, "error").mockImplementation((m: unknown) => void alerts.push(String(m)));
      try {
        const w = await funded();
        const deal = await w.dealOf();
        w.setNow(SLOT_MS + 30 * 60_000);
        await w.market.notReceived(w.buyerUser, deal.id);
        await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
        const after = await w.dealOf();
        expect(after.notMetAt).not.toBeNull();
        expect(after.notReceivedAt).toBeNull();
        expect(alerts.some((a) => a.includes("못 받았다고 했고") && a.includes("못 만났다고"))).toBe(true);
      } finally {
        spy.mockRestore();
      }
    });

    it("만나는 날 0시(KST) 전에는 누를 수 없다 (MARKET_DEAL_EXPIRED), 체인은 받지 않는다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS - 20 * HOUR); // 전날 23시 KST
      await expect(w.market.notMet(w.sellerUser, deal.id, "cancel", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule" || c.fn === "cancelBySeller")).toHaveLength(0);
      expect((await w.dealOf()).status).toBe("funded");
    });

    it("배포된 에스크로가 못 만났어를 모르면 SERVICE_UNAVAILABLE, 호출도 DB 변경도 없다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      w.escrow.supportsNotMet = false;
      const before = w.escrow.attempts;
      await expect(w.market.notMet(w.sellerUser, deal.id, "cancel", 0)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      expect(w.escrow.attempts).toBe(before);
      const kept = await w.dealOf();
      expect(kept.status).toBe("funded");
      expect(kept.sellerCancelAt).toBeNull();
      expect(kept.notMetAt).toBeNull();
      expect(kept.rescheduleCount).toBe(0);
    });

    it("48시간 안에는 노쇼 환불을 막지만, 48시간이 지나 접기가 계속 실패하면 기존 노쇼 환불로 돈이 갇히지 않는다", async () => {
      const alerts: string[] = [];
      const spy = vi.spyOn(Logger.prototype, "error").mockImplementation((m: unknown) => void alerts.push(String(m)));
      try {
        const w = await funded();
        const deal = await w.dealOf();
        const at = SLOT_MS + 30 * 60_000;
        w.setNow(at);
        await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
        w.setNow(at + NOT_MET_WINDOW_MS - 1000);
        await w.jobs.run(JOBS.shipBy, { dealId: deal.id });
        await w.market.runReconcile();
        expect((await w.dealOf()).status).toBe("funded");
        w.setNow(at + NOT_MET_WINDOW_MS + 1000);
        const ref = errandRefToBytes32(w.buyErrand);
        const orig = w.escrow.send.bind(w.escrow);
        w.escrow.send = async (call) => {
          if (call.fn === "cancelBySeller" && call.ref === ref) throw new AppError("INTERNAL", "에스크로 접기 실패"); // 접기가 계속 실패한다
          return await orig(call);
        };
        await w.market.runReconcile();
        const done = await w.dealOf();
        expect(done.status).toBe("refunded");
        expect(w.escrow.calls.filter((c) => c.fn !== "open" && "ref" in c && c.ref === ref).map((c) => c.fn)).toEqual(["refundUnshipped"]);
        expect(done.noShow).toBe(false); // 정직한 판매자에게 공개 노쇼를 남기지 않는다
        expect((await w.market.reputation(w.sellerUser)).noShows).toBe(0);
        expect(w.push.sent.find((p) => p.userId === w.sellerUser && p.kind === "deal_refunded")).toMatchObject({ title: "새 날이 안 잡혀 거래를 접었어요" });
        expect(alerts.some((a) => a.includes("48시간이 지났는데 접지 못했다"))).toBe(true);
      } finally {
        spy.mockRestore();
      }
    });

    it("동시에 다른 길이 먼저 환불했으면 접기가 체인에서 거절돼도 성공으로 돌려준다 (접기 표시는 남고 환불 이유는 판매자 접기)", async () => {
      const w = await funded();
      const pubs = capture(w);
      const deal = await w.dealOf();
      const ref = errandRefToBytes32(w.buyErrand);
      w.setNow(SLOT_MS + 30 * 60_000);
      const orig = w.escrow.send.bind(w.escrow);
      w.escrow.send = async (call) => {
        if (call.fn === "cancelBySeller") {
          w.escrow.state.set(ref, 6); // 그 사이 다른 길이 환불했다
          throw new AppError("INTERNAL", "에스크로 WrongState");
        }
        return await orig(call);
      };
      const view = await w.market.notMet(w.sellerUser, deal.id, "cancel", 0);
      expect(view.status).toBe("refunded");
      const after = await w.dealOf();
      expect(after.status).toBe("refunded");
      expect(after.sellerCancelAt).not.toBeNull();
      expect(after.noShow).toBe(false);
      expect(folds(pubs, w.sellerUser).at(-1)).toBe("거래를 접었어요 · 돌려줬어요");
    });

    it("체인 환불을 맞출 때 노쇼 환불과 접기를 둘 다 시도했으면 체인 로그(CancelledBySeller)가 이유를 가른다", async () => {
      for (const bySeller of [false, true]) {
        const w = await funded();
        const deal = await w.dealOf();
        const ref = errandRefToBytes32(w.buyErrand);
        await t.pool.query("update deals set ship_refund_attempted_at = now(), seller_cancel_at = now() where id = $1", [deal.id]);
        w.escrow.state.set(ref, 6);
        if (bySeller) w.escrow.cancelled.add(ref);
        await w.jobs.run(JOBS.reconcile, {});
        const after = await w.dealOf();
        expect(after.status).toBe("refunded");
        expect(after.noShow).toBe(!bySeller);
      }
    });

    it("자동 접기의 결과를 처음에 몰랐어도 나중에 맞출 때 판매자에게 접었다는 푸시가 간다", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const at = SLOT_MS + 30 * 60_000;
      w.setNow(at);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      w.setNow(at + NOT_MET_WINDOW_MS);
      w.escrow.unknownNext = { applied: true };
      await w.jobs.run(JOBS.notMetExpire, { dealId: deal.id });
      expect((await w.dealOf()).status).toBe("funded");
      await w.jobs.run(JOBS.reconcile, {});
      expect((await w.dealOf()).status).toBe("refunded");
      expect(w.push.sent.find((p) => p.userId === w.sellerUser && p.kind === "deal_refunded")).toMatchObject({ title: "새 날이 안 잡혀 거래를 접었어요" });
    });

    it("접기 결과를 몰랐으면(unknown) 같은 순회에서 노쇼 환불을 보내지 않고, 다음 점검이 체인을 읽어 맞춘다", async () => {
      const w = await funded();
      const deal = await w.dealOf();
      const ref = errandRefToBytes32(w.buyErrand);
      const at = SLOT_MS + 30 * 60_000;
      w.setNow(at);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      w.setNow(at + NOT_MET_WINDOW_MS + 1000);
      const orig = w.escrow.send.bind(w.escrow);
      let first = true;
      w.escrow.send = async (call) => {
        if (call.fn === "cancelBySeller" && call.ref === ref && first) {
          first = false;
          w.escrow.state.set(ref, 6);
          w.escrow.cancelled.add(ref);
          throw new EscrowUnknownError(call.fn);
        }
        return await orig(call);
      };
      await w.market.runReconcile();
      expect(w.escrow.calls.map((c) => c.fn).filter((f) => f === "refundUnshipped")).toHaveLength(0);
      await w.market.runReconcile();
      const after = await w.dealOf();
      expect(after.status).toBe("refunded");
      expect(after.noShow).toBe(false);
    });

    it("환불 이유를 체인 로그로 읽지 못하면 노쇼로 기록하지 않고 기타로 두고 알린다", async () => {
      const alerts: string[] = [];
      const spy = vi.spyOn(Logger.prototype, "error").mockImplementation((m: unknown) => void alerts.push(String(m)));
      try {
        const w = await funded();
        const deal = await w.dealOf();
        const ref = errandRefToBytes32(w.buyErrand);
        await t.pool.query("update deals set ship_refund_attempted_at = now(), seller_cancel_at = now() where id = $1", [deal.id]);
        w.escrow.state.set(ref, 6);
        w.chain.escrow.cancelledBySeller = async () => undefined;
        await w.jobs.run(JOBS.reconcile, {});
        const after = await w.dealOf();
        expect(after.status).toBe("refunded");
        expect(after.noShow).toBe(false);
        expect(alerts.some((a) => a.includes("환불 이유를 체인 로그로 가르지 못했다"))).toBe(true);
      } finally {
        spy.mockRestore();
      }
    });

    it("건넬 기한이 지난 뒤에는 못 만났어를 받지 않는다 (MARKET_DEAL_EXPIRED), 노쇼 환불 길이다", async () => {
      const w = await funded({ slots: [SLOT, SLOT2] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await expect(w.market.notMet(w.sellerUser, deal.id, "cancel", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      await expect(w.market.notMet(w.sellerUser, deal.id, "reschedule", 0)).rejects.toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
      expect(w.escrow.calls.filter((c) => c.fn === "reschedule" || c.fn === "cancelBySeller")).toHaveLength(0);
    });

    it("새 날 후보는 30일 경계에 여유를 둔다 (29일 안만)", async () => {
      const far = new Date(SLOT_MS + 30 * 24 * HOUR).toISOString();
      const w = await funded({ slots: [SLOT, far] });
      const deal = await w.dealOf();
      w.setNow(SLOT_MS + 30 * 60_000);
      await w.market.notMet(w.sellerUser, deal.id, "reschedule", 0);
      const after = await w.dealOf();
      expect(after.rescheduleCount).toBe(0);
      expect(after.notMetAt).not.toBeNull();
      expect(w.escrow.calls.map((c) => c.fn)).not.toContain("reschedule");
    });
  });

  // ------------------------------------------------------------ 계정 삭제
  // ------------------------------------------------------------ 중고 줄, 흥정 모양, 내리기 (2026-12-11b, DR-109 ~ 112)
  describe("중고 줄과 흥정 모양, 내리기 (DR-109 ~ 112)", () => {
    const factsOf = async (w: World, user: string, errandId: string) => {
      const e = await w.errands.find(errandId);
      return (await w.market.errandFacts(user, [e as ErrandRecord])).get(errandId);
    };

    it("심부름 줄 재료: 찾는 중, 흥정 중(상대 제시), 맞춤(판매자만 내 확인), 돈 맡김. 최고가는 구하기 주인에게만", async () => {
      const w = await makeWorld();
      // 짝이 생기기 전: 찾는 중, 판매는 공개 가격, 구하기는 내 최고가 (내 화면에만)
      expect(await factsOf(w, w.sellerUser, w.sellErrand)).toMatchObject({ side: "seller", stage: "searching", title: "에어팟 프로 2세대", priceAokrw: won(SHOWN_WON), withdrawable: true, locked: false, listingId: w.listing.id });
      expect(await factsOf(w, w.buyerUser, w.buyErrand)).toMatchObject({ side: "buyer", stage: "searching", title: "에어팟 프로", priceAokrw: won(CEILING_WON), ceiling: true, wantId: w.want.id });
      // 남의 심부름은 답하지 않는다
      expect(await factsOf(w, w.sellerUser, w.buyErrand)).toBeUndefined();
      await w.market.runMatch();
      const deal = await w.dealOf();
      expect(await w.market.commitHaggle(deal.id, "buyer", { kind: "offer", priceAokrw: won(AGREED_WON), message: "조금 깎아 주세요" }, "buyer:1")).toBe("offered");
      const seller = await factsOf(w, w.sellerUser, w.sellErrand);
      expect(seller).toMatchObject({ stage: "haggling", peerName: "별용이", theirOfferAokrw: won(AGREED_WON), priceAokrw: won(SHOWN_WON), withdrawable: true, locked: false });
      expect(seller?.threadId).toBeDefined();
      expect(seller?.ceiling).toBeUndefined();
      expect(dump(seller)).not.toContain(won(CEILING_WON).toString()); // 상대 최고가는 판매자 줄에 없다
      expect(dump(await factsOf(w, w.buyerUser, w.buyErrand))).not.toContain(won(FLOOR_WON).toString()); // 상대 최저가는 구매자 줄에 없다
      expect(await w.market.commitHaggle(deal.id, "seller", { kind: "accept", message: "좋아요" }, "seller:2")).toBe("agreed");
      expect(await factsOf(w, w.sellerUser, w.sellErrand)).toMatchObject({ stage: "agreed", needsYou: true, priceAokrw: won(AGREED_WON), locked: true, withdrawable: false });
      expect(await factsOf(w, w.buyerUser, w.buyErrand)).toMatchObject({ stage: "agreed", needsYou: false, priceAokrw: won(AGREED_WON) });
      await w.market.agree(w.sellErrand);
      expect(await factsOf(w, w.buyerUser, w.buyErrand)).toMatchObject({ stage: "agreed", needsYou: true });
      await w.payBuyer();
      expect(await factsOf(w, w.sellerUser, w.sellErrand)).toMatchObject({ stage: "funded", needsYou: false, place: "합정", locked: true });
    });

    it("용이끼리 상태: 흥정 중은 haggling(진행 중 탭), 성사 제안 뒤 판매자는 needs_you. 요약에 지금 제시 줄", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      expect((await w.peer.listThreads(w.sellerUser, "live", undefined)).threads.filter((x) => x.errandId === w.sellErrand)).toMatchObject([{ status: "haggling" }]);
      expect(await w.market.commitHaggle(deal.id, "buyer", { kind: "offer", priceAokrw: won(80_000), message: "조금 깎아 주세요" }, "buyer:1")).toBe("offered");
      expect(await w.market.commitHaggle(deal.id, "seller", { kind: "offer", priceAokrw: won(90_000), message: "이 정도는 받고 싶어요" }, "seller:2")).toBe("offered");
      const thread = (await w.peer.threadByRef("market", deal.id)) as { id: string };
      const detail = await w.peer.threadDetail(w.sellerUser, thread.id);
      expect(detail.summary.lines[0]).toEqual({ label: "지금 제시", value: "내 " + formatWon(won(90_000)) + " · 상대 " + formatWon(won(80_000)) });
      expect(detail.summary.lines.find((l) => l.label === "상태")?.value).toBe("흥정 중");
      // 말풍선 값 칩: 글에는 값이 없다
      expect(detail.messages.map((m) => [m.text, m.offer?.price])).toEqual([["조금 깎아 주세요", formatWon(won(80_000))], ["이 정도는 받고 싶어요", formatWon(won(90_000))]]);
      const list = (await w.peer.listThreads(w.buyerUser, "live", undefined)).threads.find((x) => x.errandId === w.buyErrand);
      expect(list?.lastMessage).toMatchObject({ text: "이 정도는 받고 싶어요", offer: { price: formatWon(won(90_000)) } });
      expect(await w.market.commitHaggle(deal.id, "seller", { kind: "accept", message: "그 값에 할게요" }, "seller:3")).toBe("rejected"); // 자기 값은 못 받는다
      expect(await w.market.commitHaggle(deal.id, "buyer", { kind: "accept", message: "그 값에 할게요" }, "buyer:4")).toBe("agreed");
      expect((await w.peer.listThreads(w.sellerUser, "live", undefined)).threads.filter((x) => x.errandId === w.sellErrand)).toMatchObject([{ status: "needs_you" }]);
      const after = await w.peer.threadDetail(w.sellerUser, thread.id);
      const accept = after.messages.at(-1);
      expect(accept).toMatchObject({ from: "system", text: "별용이가 " + formatWon(won(90_000)) + "을 받아들였어요", icon: "check", tone: "good" });
      // 받아들인 값과 다른 옛 제시는 흐리게 (past)
      expect(after.messages.filter((m) => m.offer !== undefined).map((m) => [m.offer?.price, m.offer?.past === true])).toEqual([[formatWon(won(80_000)), true], [formatWon(won(90_000)), false]]);
    });

    it("상대 찾는 중 줄: 올려 둔 매물, 걸어 둔 구하기 (짝이 생기면 빠진다)", async () => {
      const w = await makeWorld();
      const seller = await w.peer.listThreads(w.sellerUser, "live", undefined);
      expect(seller.waiting).toEqual([expect.objectContaining({ errandId: w.sellErrand, kind: "sell", title: "에어팟 프로 2세대", sub: "중고 팔기 · " + formatWon(won(SHOWN_WON)), daysLabel: "1일째" })]);
      expect(seller.waiting?.[0]?.photoUrl).toContain("ttl=300");
      const buyer = await w.peer.listThreads(w.buyerUser, "live", undefined);
      expect(buyer.waiting).toEqual([expect.objectContaining({ errandId: w.buyErrand, kind: "buy", title: "에어팟 프로", daysLabel: "1일째" })]);
      expect(buyer.waiting?.[0]?.sub).toMatch(/^중고 구하기 · .+까지$/);
      expect((await w.peer.listThreads(w.sellerUser, "done", undefined)).waiting).toBeUndefined();
      await w.market.runMatch();
      expect((await w.peer.listThreads(w.sellerUser, "live", undefined)).waiting ?? []).toEqual([]);
    });

    it("확인 기한 30분 전 푸시는 아직 안 누른 쪽에 한 번, 기한이 지나면 까닭과 시계 줄", async () => {
      const w = await matched();
      const deal = await w.dealOf();
      const soon = w.jobs.enqueued.find((j) => j.name === JOBS.confirmSoon && j.key.endsWith(":seller"));
      expect(soon?.runAt?.getTime()).toBe(w.now() + CONFIRM_WINDOW_MS - 30 * 60_000);
      await w.jobs.run(JOBS.confirmSoon, { dealId: deal.id, stage: "seller" });
      await w.jobs.run(JOBS.confirmSoon, { dealId: deal.id, stage: "seller" });
      const pushes = w.push.sent.filter((p) => p.title === "확인할 차례가 30분 남았어요");
      expect(pushes.length).toBeGreaterThan(0);
      expect(new Set(pushes.map((p) => p.key)).size).toBe(1); // 알림 키가 하나라 알림 쪽에서 한 번만 간다
      expect(pushes[0]).toMatchObject({ userId: w.sellerUser, body: "별용이와 " + formatWon(won(AGREED_WON)) + "에 맞췄어요. 안 누르면 이야기가 끝나요" });
      // 이미 눌렀으면 보내지 않는다
      const w2 = await agreed();
      const before = w2.push.sent.length;
      await w2.jobs.run(JOBS.confirmSoon, { dealId: (await w2.dealOf()).id, stage: "seller" });
      expect(w2.push.sent.length).toBe(before);
      // 기한 지남: 판매자에게만 까닭, 이야기 끝 시계 줄
      await w.jobs.run(JOBS.confirmTimeout, { dealId: deal.id, stage: "seller" });
      const done = (await w.peer.listThreads(w.sellerUser, "done", undefined)).threads.find((x) => x.errandId === w.sellErrand);
      expect(done).toMatchObject({ status: "closed", endReason: "이대로 팔래를 2시간 안에 안 눌러서 끝났어요" });
      expect((await w.peer.listThreads(w.buyerUser, "done", undefined)).threads.find((x) => x.errandId === w.buyErrand)?.endReason).toBeUndefined();
      const thread = (await w.peer.threadByRef("market", deal.id)) as { id: string };
      expect((await w.peer.threadDetail(w.sellerUser, thread.id)).messages.at(-1)).toMatchObject({ from: "system", icon: "clock", ends: true, text: expect.stringMatching(/^확인 시간 2시간이 지나 이야기가 끝났어요 · \d+월 \d+일/) });
    });

    it("내리기 카드: 카드만 만든다 (아무것도 내리지 않는다). 흥정 중이면 판 안 info 줄, 성사 제안 뒤는 LOCKED", async () => {
      const w = await talking();
      const out = await w.market.takedownCard(w.sellerUser);
      expect("card" in out).toBe(true);
      const card = (out as { card: ConfirmCard }).card;
      expect(card).toMatchObject({
        say: "에어팟 프로 2세대를 내릴까용?",
        action: "none",
        offer: { title: "에어팟 프로 2세대", sub: "올린 지 1일 · " + formatWon(won(SHOWN_WON)) },
        notes: [{ icon: "info", text: "별용이와 흥정 중이에요. 내리면 흥정도 접혀요." }],
        primary: { label: "내려 줘", action: { do: "market", op: "withdraw", listingId: w.listing.id } },
        secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
        market: { noteInside: true },
        fold: { status: "내렸어요" },
      });
      expect(card.consentToken).toBeUndefined();
      expect((await t.pool.query("select status from listings where id = $1", [w.listing.id])).rows[0].status).toBe("matched"); // 그대로
      expect((await w.dealOf()).status).toBe("matched");
      // 구매자 쪽
      const want = await w.market.takedownCard(w.buyerUser, w.buyErrand);
      expect((want as { card: ConfirmCard }).card).toMatchObject({ say: "에어팟 프로 2세대 구하기를 그만둘까용?", primary: { action: { wantId: w.want.id } }, fold: { status: "그만 찾기로 했어요" } });
      // 성사 제안 뒤
      const m = await matched();
      // 돈을 맡기기 전(성사 제안): 판매자가 확인 카드 차례, 구매자는 기다린다
      expect(await m.market.takedownCard(m.sellerUser, m.sellErrand)).toMatchObject({ error: "LOCKED", side: "seller", phase: "agreed", myTurn: true });
      expect(await m.market.takedownCard(m.buyerUser, m.buyErrand)).toMatchObject({ error: "LOCKED", side: "buyer", phase: "agreed", myTurn: false });
      await expect(m.market.withdrawListing(m.sellerUser, m.listing.id)).rejects.toMatchObject({ code: "MARKET_LISTING_CLOSED" });
    });

    it("서버가 닫은 매물, 구하기(노쇼 환불)는 내렸어요가 아니라 닫힌 줄이고 환불됐어요. 돈이 맡겨진 거래의 내리기는 LOCKED funded", async () => {
      const w = await funded();
      expect(await w.market.takedownCard(w.sellerUser, w.sellErrand)).toMatchObject({ error: "LOCKED", side: "seller", phase: "funded" });
      const id = (await w.dealOf()).id;
      w.setNow(SLOT_MS + SHIP_GRACE_MS + 1000);
      await w.jobs.run(JOBS.shipBy, { dealId: id });
      expect((await w.dealOf()).status).toBe("refunded");
      expect((await t.pool.query("select status from listings where id = $1", [w.listing.id])).rows[0].status).toBe("withdrawn");
      const seller = await factsOf(w, w.sellerUser, w.sellErrand);
      expect(seller).toMatchObject({ stage: "closed", refunded: true, withdrawable: false });
      expect(await factsOf(w, w.buyerUser, w.buyErrand)).toMatchObject({ stage: "closed", refunded: true });
      expect(await w.market.takedownCard(w.sellerUser, w.sellErrand)).toMatchObject({ error: "NONE" }); // 닫힌 매물은 후보도 아니다
    });

    it("늦은 결제 직후는 닫힌 줄이지만 환불됐어요가 아니다 (돈이 아직 안 돌아왔다)", async () => {
      const w = await agreed();
      const id = (await w.dealOf()).id;
      await w.jobs.run(JOBS.confirmTimeout, { dealId: id, stage: "buyer" });
      const q = (await w.errands.find(w.buyErrand))?.quote as { quoteHash: `0x${string}` };
      w.payments.set(errandRefToBytes32(w.buyErrand), { status: "paid", paidAtMs: T0, quoteHash: q.quoteHash });
      await w.market.runReconcile();
      expect((await t.pool.query("select late_payment_at from deals where id = $1", [id])).rows[0].late_payment_at).not.toBeNull();
      const buyer = await factsOf(w, w.buyerUser, w.buyErrand);
      expect(buyer).toMatchObject({ stage: "closed" });
      expect(buyer?.refunded).toBeUndefined();
    });

    it("사진 서명이 안 되면 사진 없이, 공용 조회가 안 되면 중고 사실 없이 (목록 전체가 실패하지 않는다)", async () => {
      const w = await makeWorld();
      const sign = w.store.signedUrl.bind(w.store);
      w.store.signedUrl = () => {
        throw new Error("서명 실패");
      };
      const seller = await factsOf(w, w.sellerUser, w.sellErrand);
      expect(seller).toMatchObject({ stage: "searching", title: "에어팟 프로 2세대" });
      expect(seller?.thumb).toBeUndefined();
      expect((await w.peer.listThreads(w.sellerUser, "live", undefined)).waiting?.[0]?.photoUrl).toBeUndefined();
      w.store.signedUrl = sign;
      const listings = w.repo.listingsOfUser.bind(w.repo);
      w.repo.listingsOfUser = async () => {
        throw new Error("DB 실패");
      };
      const e = await w.errands.find(w.sellErrand);
      expect((await w.market.errandFacts(w.sellerUser, [e as ErrandRecord])).size).toBe(0);
      w.repo.listingsOfUser = listings;
    });

    it("사용자가 내린 매물은 지난 거래가 값이 안 맞아 접혔어도 내렸어요", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      expect(await w.market.commitHaggle(deal.id, "seller", { kind: "walk", message: "이번엔 어렵겠어요" }, "seller:1")).toBe("walked");
      await w.market.withdrawListing(w.sellerUser, w.listing.id);
      expect(await factsOf(w, w.sellerUser, w.sellErrand)).toMatchObject({ stage: "withdrawn" });
      expect((await factsOf(w, w.sellerUser, w.sellErrand))?.refunded).toBeUndefined();
    });

    it("흥정 중에 내리면 상대에게 끝 줄과 접힌 줄, 내 줄은 내렸어요(그만둠, 못 감이 아니다)", async () => {
      const w = await talking();
      const deal = await w.dealOf();
      const thread = (await w.peer.threadByRef("market", deal.id)) as { id: string };
      await w.market.withdrawListing(w.sellerUser, w.listing.id);
      expect((await w.dealOf()).status).toBe("failed");
      expect((await w.peer.threadDetail(w.buyerUser, thread.id)).messages.at(-1)).toMatchObject({ from: "system", text: "판매자가 매물을 내렸어요 · 이야기가 끝났어요", ends: true });
      expect((await w.peer.listThreads(w.buyerUser, "done", undefined)).threads.find((x) => x.errandId === w.buyErrand)).toMatchObject({ status: "closed" });
      // 구매자 대화의 이야기 줄은 "꽃용이와 이야기 끝 · 매물이 내려갔어요"로 접힌다 (글은 foldTalkEnded, market-cards.spec)
      expect(w.cards.seen.filter((x) => x.card === "peerEnded").map((x) => (x.data as { foldReason?: string; peerName: string }))).toContainEqual(expect.objectContaining({ foldReason: "listingWithdrawn", peerName: "꽃용이" }));
      expect(await factsOf(w, w.sellerUser, w.sellErrand)).toMatchObject({ stage: "withdrawn", withdrawable: false });
      // 구하기를 그만두면
      const w2 = await talking();
      const thread2 = (await w2.peer.threadByRef("market", (await w2.dealOf()).id)) as { id: string };
      await w2.market.withdrawWant(w2.buyerUser, w2.want.id);
      expect((await w2.peer.threadDetail(w2.sellerUser, thread2.id)).messages.at(-1)).toMatchObject({ text: "구매자가 구하기를 그만뒀어요 · 이야기가 끝났어요" });
      expect(w2.cards.seen.filter((x) => x.card === "peerEnded").map((x) => (x.data as { foldReason?: string; peerName: string }))).toContainEqual(expect.objectContaining({ foldReason: "wantWithdrawn", peerName: "별용이" }));
    });
  });

  describe("계정 삭제", () => {
    it("진행 중 거래가 있는지 알려 주고, 삭제하면 사진, 구하기, 매물을 지운다 (거래가 걸린 것은 내용만 비운다)", async () => {
      const w = await matched();
      expect(await w.market.hasOpenDeal(w.sellerUser)).toBe(true);
      expect(await w.market.hasOpenDeal(await insertUser(t.db))).toBe(false);
      const w2 = await makeWorld({ open: false });
      await w2.market.onAccountDeleted({ userId: w2.sellerUser });
      expect((await t.pool.query("select count(*)::int as n from listings where user_id = $1", [w2.sellerUser])).rows[0].n).toBe(0);
      expect(w2.store.objects.size).toBe(0);
      await w.market.decline(w.sellErrand);
      await w.market.onAccountDeleted({ userId: w.sellerUser });
      const left = await t.pool.query("select title, body, floor_enc, status from listings where user_id = $1", [w.sellerUser]);
      expect(left.rows).toEqual([{ title: "삭제됨", body: "", floor_enc: "", status: "withdrawn" }]);
    });
  });
});
