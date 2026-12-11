import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { AppError, wonToAokrw } from "@yongi/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { FakeEscrow, FakePhotoStore, fakeChain, fakeJobs, fakeNotifications, jpegWithGps } from "../../../test/market-kit";
import { EVENTS } from "../../common/events";
import type { ErrandChangedEvent, PeerTurnEvent } from "../../common/events";
import { ceilingWonFor, DEMO_BUYERS, DEMO_BUYER_IDS, DEMO_SELLERS, DEMO_SELLER_IDS, DEMO_USER_IDS, isDemoUserId } from "../../demo-peers/roster";
import { resetDemoPeers, seedDemoUsers } from "../../demo-peers/rows";
import { CardsService } from "../cards/cards.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import { PeerRepository } from "../peer/peer.repository";
import { PeerService } from "../peer/peer.service";
import type { UsersService } from "../users/users.service";
import { DEMO_PEERS_JOB, DemoPeersDriver, demoSlots } from "./demo-peers.driver";
import { MarketRepository } from "./market.repository";
import { JOBS, MarketService } from "./market.service";

const won = (n: number): bigint => wonToAokrw(BigInt(n));
const T0 = Date.UTC(2026, 11, 9, 3, 0, 0); // 2026-12-09 12:00 KST

describe("데모 상대 (개발 전용)", () => {
  let t: TestDb;
  // 시험마다 새 DB: 진짜 사용자의 행(reset이 건드리지 않는 것)이 다음 시험의 짝 찾기에 끼어들지 않게
  beforeEach(async () => {
    Logger.overrideLogger(false);
    t = await createTestDb();
  });
  afterEach(async () => {
    await t.drop();
  });

  async function makeWorld(demoPeers: boolean) {
    const time = { now: T0 };
    const emitter = new EventEmitter2();
    const errands = new ErrandsService(new ErrandsRepository(t.db), emitter);
    const users = {
      get: async (id: string) => {
        const { rows } = await t.pool.query("select id, yongi_name from users where id = $1", [id]);
        if (rows[0] === undefined) throw new AppError("NOT_FOUND", "사용자가 없다");
        return rows[0];
      },
      // 진짜 사용자는 지갑이 있고 데모 사용자는 없다 (실제 UsersService.walletOf와 같다)
      walletOf: async (id: string) => {
        if (isDemoUserId(id)) throw new AppError("NOT_FOUND", "지갑이 없다");
        return "0x" + "11".repeat(20);
      },
      // 진짜 getMe는 체인 용이(agents 행)를 읽어 데모 사용자에서 "용이가 없다"로 던진다. 상대 보기는 getMe를 쓰면 안 된다
      getMe: async (id: string) => {
        if (isDemoUserId(id)) throw new AppError("NOT_FOUND", "용이가 없다");
        const { rows } = await t.pool.query("select yongi_name, species from users where id = $1", [id]);
        return { user: { yongiName: rows[0]?.yongi_name ?? "용이", species: rows[0]?.species ?? "forest" }, identity: { verified: false } };
      },
      peerProfile: async (id: string) => {
        const { rows } = await t.pool.query("select yongi_name, species from users where id = $1", [id]);
        return { yongiName: rows[0]?.yongi_name ?? null, species: rows[0]?.species ?? null, verified: false };
      },
    } as unknown as UsersService;
    const peer = new PeerService(new PeerRepository(t.db), users, emitter, testConfig());
    const jobs = fakeJobs();
    const escrow = new FakeEscrow();
    const fc = fakeChain(escrow);
    // 카드는 진짜 CardsService와 ConsentService (구매자 데모의 결제 카드가 지갑 없이 만들어지는지 본다)
    const consent = new ConsentService(new ConsentRepository(t.db), testConfig(), { nowMs: () => time.now }, jobs.jobs);
    const cards = { cards: new CardsService(consent, users, { nowMs: () => time.now }) };
    const repo = new MarketRepository(t.db);
    const config = testConfig({ demoPeers });
    const clock = { nowMs: () => time.now };
    const market = new MarketService(errands, cards.cards, users, fc.chain, fakeNotifications().notifications, jobs.jobs, peer, repo, config, clock, emitter, escrow, new FakePhotoStore());
    market.onModuleInit();
    const turns: PeerTurnEvent[] = [];
    emitter.on(EVENTS.peerTurn, (e: PeerTurnEvent) => turns.push(e));
    const driver = new DemoPeersDriver(market, repo, errands, users, jobs.jobs, config, clock);
    return { market, errands, peer, repo, jobs, escrow, driver, turns, emitter, users, time, consent, cards: cards.cards };
  }
  type World = Awaited<ReturnType<typeof makeWorld>>;

  /** 진짜 사용자가 매물을 올려 열었다 (사진 하나, 공개 가격 1,100원, 최저가 1,000원). */
  async function realListing(w: World, title: string, area = "역삼"): Promise<{ userId: string; errandId: string; listingId: string }> {
    const userId = await insertUser(t.db, { yongiName: "내용이", species: "flower" });
    const errandId = await insertErrand(t.db, userId, { kind: "sell", status: "awaiting_confirm" });
    const photo = await w.market.uploadPhoto(userId, jpegWithGps());
    const listing = await w.market.createListingDraft(userId, errandId, { title, body: "상태 좋아요", photoIds: [photo.id], priceShownAokrw: won(1100), floorAokrw: won(1000), area, slots: demoSlots(T0), category: "" });
    await w.market.open(errandId);
    return { userId, errandId, listingId: listing.id };
  }

  /** 용이끼리 흥정 (Y-41): 데모 용이도 진짜 용이와 같은 agent 길(peer.turn -> 흥정 도구 -> commitHaggle)로 값을 낸다. 여기서는 그 끝의 적기만 대신 부른다. */
  async function haggle(w: World, dealId: string, wonAmount: bigint): Promise<void> {
    expect(await w.market.commitHaggle(dealId, "buyer", { kind: "offer", priceAokrw: wonToAokrw(wonAmount), message: "이 값이면 살게요" }, "buyer:demo")).toBe("offered");
    expect(await w.market.commitHaggle(dealId, "seller", { kind: "accept", message: "좋아요" }, "seller:demo")).toBe("agreed");
  }

  const count = async (sql: string, args: unknown[] = []): Promise<number> => (await t.pool.query(sql, args)).rows[0].n as number;

  describe("스위치: 꺼져 있으면 아무것도 하지 않는다", () => {
    it("기본 설정(demoPeers false)이면 작업을 등록하지 않고, 사건에도 반응하지 않고, tick은 아무 행도 만들지 않는다", async () => {
      const w = await makeWorld(false);
      await seedDemoUsers(t.pool);
      const real = await realListing(w, "꺼진 시험 물건");
      w.driver.onModuleInit();
      expect(w.driver.enabled).toBe(false);
      expect(w.jobs.handlers.has(DEMO_PEERS_JOB)).toBe(false);
      await w.driver.onErrandChanged({ errandId: real.errandId, userId: real.userId, from: "awaiting_confirm", to: "waiting_external", eventType: "market_opened", substep: "listed" });
      expect(w.jobs.enqueued.filter((j) => j.name === DEMO_PEERS_JOB)).toHaveLength(0);
      expect(await w.driver.tick()).toEqual({ listings: 0, wants: 0, refreshed: 0 });
      expect(await count("select count(*)::int as n from listings where user_id = any($1::uuid[])", [[...DEMO_USER_IDS]])).toBe(0);
      expect(await count("select count(*)::int as n from errands where user_id = any($1::uuid[])", [[...DEMO_USER_IDS]])).toBe(0);
      await resetDemoPeers(t.pool);
    });

    it("켜면 매 분 도는 작업을 등록한다. 진짜 사용자의 매물 열림과 초안 카드에만 반응하고, 데모 사용자와 다른 사건은 무시한다", async () => {
      const w = await makeWorld(true);
      w.driver.onModuleInit();
      expect(w.jobs.options.get(DEMO_PEERS_JOB)).toMatchObject({ cron: "* * * * *", retryLimit: 0 });
      const ev = (userId: string, eventType: string): ErrandChangedEvent => ({ errandId: "e", userId, from: null, to: "x", eventType, substep: null });
      await w.driver.onErrandChanged(ev("11111111-1111-4111-8111-111111111111", "paid"));
      await w.driver.onErrandChanged(ev(DEMO_BUYER_IDS[0] as string, "market_opened"));
      expect(w.jobs.enqueued.filter((j) => j.name === DEMO_PEERS_JOB)).toHaveLength(0);
      await w.driver.onErrandChanged(ev("11111111-1111-4111-8111-111111111111", "market_opened"));
      await w.driver.onErrandChanged(ev("11111111-1111-4111-8111-111111111111", "card_issued"));
      expect(w.jobs.enqueued.filter((j) => j.name === DEMO_PEERS_JOB)).toHaveLength(1); // 같은 키는 하나로
    });

    it("진짜 사용자가 아무것도 안 했으면 기다린다 (어느 동네인지, 무엇을 파는지 모른다): 데모 사용자만 있는 DB에서 tick은 아무 행도 만들지 않는다", async () => {
      const w = await makeWorld(true);
      await seedDemoUsers(t.pool);
      expect(await w.repo.latestAreaOutside(DEMO_USER_IDS)).toBeUndefined();
      expect(await w.driver.tick()).toEqual({ listings: 0, wants: 0, refreshed: 0 });
      expect(await count("select count(*)::int as n from errands")).toBe(0);
    });

    it("seed를 안 한 DB에서는 아무것도 하지 않는다 (사용자 행이 없으면 건너뛴다)", async () => {
      const w = await makeWorld(true);
      await realListing(w, "스윙칩");
      expect(await w.driver.tick()).toEqual({ listings: 0, wants: 0, refreshed: 0 });
      expect(await count("select count(*)::int as n from wants")).toBe(0);
    });
  });

  describe("표시와 지우기", () => {
    it("roster: 데모 id는 여섯 개, 구매자 셋과 판매자 셋, 서로 겹치지 않는다. 최고가 비율은 100원 단위로 내림한다", () => {
      expect(new Set(DEMO_USER_IDS).size).toBe(6);
      expect(DEMO_BUYERS).toHaveLength(3);
      expect(DEMO_SELLERS).toHaveLength(3);
      expect(DEMO_SELLER_IDS.some((id) => DEMO_BUYER_IDS.includes(id))).toBe(false);
      expect(isDemoUserId(DEMO_BUYER_IDS[0] as string)).toBe(true);
      expect(isDemoUserId("11111111-1111-4111-8111-111111111111")).toBe(false);
      expect(ceilingWonFor(1100n, 105n)).toBe(1100n);
      expect(ceilingWonFor(1100n, 95n)).toBe(1000n);
      expect(ceilingWonFor(1100n, 85n)).toBe(900n);
      expect(ceilingWonFor(10n, 50n)).toBe(100n); // 최소 100원
    });

    it("seed는 users 행만 만들고 멱등이다: 지갑(pouchi_accounts), 본인 인증, 세션은 없다", async () => {
      await resetDemoPeers(t.pool);
      expect(await seedDemoUsers(t.pool)).toEqual({ inserted: 6, kept: 0 });
      expect(await seedDemoUsers(t.pool)).toEqual({ inserted: 0, kept: 6 });
      const ids = [...DEMO_USER_IDS];
      expect(await count("select count(*)::int as n from users where id = any($1::uuid[]) and display_name like '[데모] %'", [ids])).toBe(6);
      expect(await count("select count(*)::int as n from pouchi_accounts where user_id = any($1::uuid[])", [ids])).toBe(0);
      expect(await count("select count(*)::int as n from identities where user_id = any($1::uuid[])", [ids])).toBe(0);
      expect(await count("select count(*)::int as n from sessions where user_id = any($1::uuid[])", [ids])).toBe(0);
      await resetDemoPeers(t.pool);
    });

    it("reset은 표시된 행만 지운다: 진짜 사용자의 매물, 심부름, 진짜끼리의 거래와 이야기는 그대로, 데모와 짝이던 내 매물은 다시 열린다", async () => {
      const w = await makeWorld(true);
      await resetDemoPeers(t.pool);
      await seedDemoUsers(t.pool);
      // 진짜끼리의 거래 (데모와 상관없다)
      const sellerA = await realListing(w, "진짜끼리 닌자 카메라", "합정");
      const buyerA = await insertUser(t.db, { yongiName: "사는이", species: "water" });
      const buyErrandA = await insertErrand(t.db, buyerA, { kind: "buy", status: "awaiting_confirm" });
      await w.market.createWantDraft(buyerA, buyErrandA, { summary: "닌자 카메라", conditions: [], ceilingAokrw: won(5000), area: "합정", category: "" });
      await w.market.open(buyErrandA);
      expect(await w.market.runMatch()).toBeGreaterThanOrEqual(1);
      const realDeal = (await w.repo.dealBySellerErrand(sellerA.errandId))?.id as string;
      // 데모와 짝: 내가 판매자, 데모 구매자가 산다
      const mine = await realListing(w, "스윙칩 새것");
      expect(await w.driver.tick()).toMatchObject({ wants: 3 });
      expect(await w.market.runMatch()).toBe(1);
      expect((await w.repo.dealBySellerErrand(mine.errandId))?.status).toBe("matched"); // 흥정 중
      await haggle(w, (await w.repo.dealBySellerErrand(mine.errandId))?.id as string, 1050n);
      expect((await w.repo.dealBySellerErrand(mine.errandId))?.status).toBe("proposed");
      const beforeReal = {
        listings: await count("select count(*)::int as n from listings where user_id = any($1::uuid[])", [[mine.userId, sellerA.userId]]),
        errands: await count("select count(*)::int as n from errands where user_id = any($1::uuid[])", [[mine.userId, sellerA.userId, buyerA]]),
        threads: await count("select count(*)::int as n from peer_threads where ref_id = $1", [realDeal]),
      };

      const report = await resetDemoPeers(t.pool);
      expect(report).toMatchObject({ users: 6, listings: 3, wants: 3, deals: 1, threads: 1, reopened: 1 });
      // 데모 행은 어디에도 없다
      const ids = [...DEMO_USER_IDS];
      for (const [table, col] of [["users", "id"], ["errands", "user_id"], ["listings", "user_id"], ["wants", "user_id"], ["market_photos", "user_id"]] as const) {
        expect(await count(`select count(*)::int as n from ${table} where ${col} = any($1::uuid[])`, [ids]), table).toBe(0);
      }
      // 진짜 행은 그대로
      expect(await count("select count(*)::int as n from listings where user_id = any($1::uuid[])", [[mine.userId, sellerA.userId]])).toBe(beforeReal.listings);
      expect(await count("select count(*)::int as n from errands where user_id = any($1::uuid[])", [[mine.userId, sellerA.userId, buyerA]])).toBe(beforeReal.errands);
      expect(await count("select count(*)::int as n from peer_threads where ref_id = $1", [realDeal])).toBe(beforeReal.threads);
      expect((await w.repo.deal(realDeal))?.status).toBeDefined();
      // 내 매물은 거래 없던 상태로 (matched에 걸려 있지 않다)
      expect((await t.pool.query("select status from listings where id = $1", [mine.listingId])).rows[0].status).toBe("listed");
      expect((await t.pool.query("select status, substep from errands where id = $1", [mine.errandId])).rows[0]).toEqual({ status: "waiting_external", substep: "listed" });
      // 두 번 돌려도 같다
      expect(await resetDemoPeers(t.pool)).toMatchObject({ users: 0, errands: 0, deals: 0, listings: 0 });
    });

    it("거래 상태가 matched여도 에스크로 열기를 보낸 흔적(escrow_tx, open_unknown_at, late_payment_at)이 있으면 지우지 않는다", async () => {
      for (const column of ["escrow_tx = '0xabc'", "open_unknown_at = now()", "late_payment_at = now()"]) {
        const w = await makeWorld(true);
        await resetDemoPeers(t.pool);
        await seedDemoUsers(t.pool);
        await realListing(w, "흔적 물건 " + column.slice(0, 4));
        await w.driver.tick();
        await w.market.runMatch();
        await t.pool.query(`update deals set ${column} where buyer_errand_id in (select id from errands where user_id = any($1::uuid[]))`, [[...DEMO_USER_IDS]]);
        await expect(resetDemoPeers(t.pool), column).rejects.toThrow(/체인 흔적/);
        expect(await count("select count(*)::int as n from users where id = any($1::uuid[])", [[...DEMO_USER_IDS]])).toBe(6);
        await t.pool.query("update deals set escrow_tx = null, open_unknown_at = null, late_payment_at = null, status = 'failed'");
        await resetDemoPeers(t.pool);
      }
    });

    it("에스크로가 시작된 데모 거래가 있으면 아무것도 지우지 않고 던진다", async () => {
      const w = await makeWorld(true);
      await resetDemoPeers(t.pool);
      await seedDemoUsers(t.pool);
      await realListing(w, "돈 걸린 물건");
      await w.driver.tick();
      await w.market.runMatch();
      await t.pool.query("update deals set status = 'funded' where buyer_errand_id in (select id from errands where user_id = any($1::uuid[]))", [[...DEMO_USER_IDS]]);
      await expect(resetDemoPeers(t.pool)).rejects.toThrow(/에스크로/);
      expect(await count("select count(*)::int as n from users where id = any($1::uuid[])", [[...DEMO_USER_IDS]])).toBe(6);
      await t.pool.query("update deals set status = 'failed' where buyer_errand_id in (select id from errands where user_id = any($1::uuid[]))", [[...DEMO_USER_IDS]]);
      await resetDemoPeers(t.pool);
    });
  });

  describe("통합: 데모 상대가 나서서 짝이 지어지고 용이끼리 이야기가 열린다 (결제 전까지)", () => {
    it("내가 매물을 올리면 구매자 데모 셋이 구하기를 걸고, 짝 찾기가 첫 구매자와 거래, 용이끼리 이야기를 만든다 (구매자 쪽 차례 사건이 열린다)", async () => {
      const w = await makeWorld(true);
      await resetDemoPeers(t.pool);
      await seedDemoUsers(t.pool);
      const mine = await realListing(w, "스윙칩");
      const first = await w.driver.tick();
      expect(first).toEqual({ listings: 3, wants: 3, refreshed: 0 });
      expect(await w.driver.tick()).toEqual({ listings: 0, wants: 0, refreshed: 0 }); // 멱등
      // 구매자 데모의 구하기: 내 매물 제목, 내 동네, 서로 다른 최고가 (한계 가격은 암호화되어 있다)
      const wants = (await t.pool.query("select user_id, summary, area, status, ceiling_enc from wants where user_id = any($1::uuid[]) order by created_at", [[...DEMO_BUYER_IDS]])).rows;
      expect(wants).toHaveLength(3);
      for (const x of wants) {
        expect(x).toMatchObject({ summary: "스윙칩", area: "역삼", status: "wanting" });
        expect((x.ceiling_enc as string).startsWith("v1:")).toBe(true);
      }
      // 판매자 데모의 매물: 사진 하나, 내 동네, 열림
      const listings = (await t.pool.query("select title, area, status, jsonb_array_length(photo_ids) as photos from listings where user_id = any($1::uuid[])", [[...DEMO_SELLER_IDS]])).rows;
      expect(listings).toHaveLength(3);
      for (const l of listings) expect(l).toMatchObject({ area: "역삼", status: "listed", photos: 1 });

      // 짝 찾기: 내 매물 하나에 거래 하나 (첫 구매자), 이야기가 두 심부름 사이에 열린다
      expect(await w.market.runMatch()).toBeGreaterThanOrEqual(1);
      const deal = await w.repo.dealBySellerErrand(mine.errandId);
      expect(deal).toBeDefined();
      const buyerErrand = (await t.pool.query("select user_id from errands where id = $1", [deal?.buyerErrandId])).rows[0].user_id as string;
      expect(DEMO_BUYER_IDS).toContain(buyerErrand);
      const thread = await w.peer.threadByRef("market", deal?.id as string);
      expect(thread?.errandIds).toContain(mine.errandId);
      expect(thread?.errandIds).toContain(deal?.buyerErrandId);
      // 구매자 데모 용이의 차례가 열렸다: 같은 서버 코드(peer.turn → agent)가 말을 쓴다 (여기서는 줄을 가짜로 적지 않는다)
      expect(w.turns.some((e) => e.toErrandId === deal?.buyerErrandId && e.refId === deal?.id)).toBe(true);
      expect((await t.pool.query("select count(*)::int as n from peer_lines where thread_id = $1 and role = 'yongi'", [thread?.id])).rows[0].n).toBe(0);
      // 서로 맞는 가격이면 내가 "이대로 팔래"를 누를 차례: 거래는 proposed
      expect(deal?.status).toBe("matched"); // 짝 순간에는 값을 정하지 않는다: 용이끼리 흥정한다 (Y-41)
      // 데모 구매자 용이도 자기 최고가 하나만 안다 (보여 준 가격의 105%, 100원 단위). 판매자 최저가는 그 쪽에 없다
      expect(await w.market.haggleFacts(deal?.id as string, "buyer")).toMatchObject({ limitAokrw: wonToAokrw(ceilingWonFor(1100n, DEMO_BUYERS[0]?.ceilingPercent ?? 0n)), priceShownAokrw: won(1100) });
      await haggle(w, deal?.id as string, 1050n);
      expect((await w.repo.deal(deal?.id as string))?.status).toBe("proposed");

      // 결제와 에스크로: 아무것도 보내지 않았다. 데모 사용자에게는 지갑이 없다
      expect(w.escrow.attempts).toBe(0);
      expect(await count("select count(*)::int as n from pouchi_accounts where user_id = any($1::uuid[])", [[...DEMO_USER_IDS]])).toBe(0);
      await resetDemoPeers(t.pool);
    });

    it("내가 이대로 팔래를 누르면 구매자 데모는 결제 카드만 받고 멈춘다 (결제를 기다림, 체인 호출 0)", async () => {
      const w = await makeWorld(true);
      await seedDemoUsers(t.pool);
      const mine = await realListing(w, "스윙칩");
      await w.driver.tick();
      await w.market.runMatch();
      const deal = await w.repo.dealBySellerErrand(mine.errandId);
      expect(deal?.status).toBe("matched");
      await haggle(w, deal?.id as string, 1050n);
      await w.market.agree(mine.errandId); // 내가 카드에서 이대로 팔래를 누른 것
      expect((await w.repo.deal(deal?.id as string))?.status).toBe("seller_agreed");
      // 내 쪽: 구매자 결제를 기다린다. 데모 구매자 쪽: 결제 카드가 나왔고 아무도 누르지 않는다
      expect((await t.pool.query("select status, substep from errands where id = $1", [mine.errandId])).rows[0]).toEqual({ status: "waiting_external", substep: "deal_pending_pay" });
      const buyer = (await t.pool.query("select user_id, status from errands where id = $1", [deal?.buyerErrandId])).rows[0];
      expect(DEMO_BUYER_IDS).toContain(buyer.user_id);
      expect(buyer.status).toBe("awaiting_confirm");
      expect(await count("select count(*)::int as n from consents where errand_id = $1 and used_at is not null", [deal?.buyerErrandId])).toBe(0);
      expect(w.escrow.attempts).toBe(0);
      expect(w.jobs.enqueued.some((j) => j.name === JOBS.confirmTimeout && j.key.endsWith(":buyer"))).toBe(true); // 2시간 안에 결제가 없으면 거래는 접히고 내 매물은 다시 열린다
      await resetDemoPeers(t.pool);
      expect((await t.pool.query("select status from listings where id = $1", [mine.listingId])).rows[0].status).toBe("listed");
    });

    it("내가 구해 줘를 걸면 판매자 데모의 매물이 맞고, 판매자 데모는 합의를 누르지 않는다 (지갑이 없다: 거래는 판매자 확인 대기에서 멈춘다)", async () => {
      const w = await makeWorld(true);
      await resetDemoPeers(t.pool);
      await seedDemoUsers(t.pool);
      const me = await insertUser(t.db, { yongiName: "내용이", species: "flower" });
      const wantErrand = await insertErrand(t.db, me, { kind: "buy", status: "awaiting_confirm" });
      await w.market.createWantDraft(me, wantErrand, { summary: "에어팟", conditions: ["정품"], ceilingAokrw: won(140_000), area: "합정", category: "" });
      // 초안 카드를 받은 때 (아직 걸어 두기 전): 판매자 데모가 나선다, 동네는 내 구하기의 동네
      expect((await w.driver.tick()).listings).toBe(3);
      expect((await t.pool.query("select area from listings where user_id = any($1::uuid[])", [[...DEMO_SELLER_IDS]])).rows.every((r: { area: string }) => r.area === "합정")).toBe(true);
      await w.market.open(wantErrand);
      expect(await w.market.runMatch()).toBe(1);
      const deal = await w.repo.dealByBuyerErrand(wantErrand);
      expect(deal?.status).toBe("matched");
      expect((await w.market.haggleFacts(deal?.id as string, "seller")).limitAokrw).toBe(wonToAokrw(DEMO_SELLERS[0]?.floorWon ?? 0n)); // 데모 판매자 용이는 자기 최저가 하나만
      await haggle(w, deal?.id as string, 135_000n);
      const sellerUser = (await t.pool.query("select user_id from errands where id = $1", [deal?.sellerErrandId])).rows[0].user_id as string;
      expect(DEMO_SELLER_IDS).toContain(sellerUser);
      // 몇 번을 더 돌려도 합의로 가지 않는다: 구동기에 합의를 누르는 길이 없다
      await w.driver.tick();
      await w.driver.tick();
      expect((await w.repo.deal(deal?.id as string))?.status).toBe("proposed");
      expect(w.escrow.attempts).toBe(0);
      expect(w.jobs.enqueued.filter((j) => j.name === JOBS.match).length).toBeGreaterThan(0);
      await resetDemoPeers(t.pool);
    });

    it("데모끼리는 짝이 되지 않는다: 같은 동네에 겹치는 낱말(프로)이 있어도 데모 구매자의 구하기는 데모 판매자 매물과 거래를 만들지 않는다", async () => {
      const w = await makeWorld(true);
      await seedDemoUsers(t.pool);
      await realListing(w, "스윙칩", "합정");
      await w.driver.tick(); // 데모 판매자 매물 셋(에어팟 프로 2세대 ...)과 구매자 구하기 (제목 스윙칩)
      // 데모 구매자가 "에어팟 프로"를 구한다 (데모 판매자 매물과 낱말, 동네가 겹친다)
      const b = DEMO_BUYERS[0]?.id as string;
      const errandId = await insertErrand(t.db, b, { kind: "buy", status: "awaiting_confirm" });
      await w.market.createWantDraft(b, errandId, { summary: "에어팟 프로", conditions: [], ceilingAokrw: won(140_000), area: "합정", category: "" });
      await w.market.open(errandId);
      await w.market.runMatch();
      expect(await count("select count(*)::int as n from deals where buyer_errand_id = $1", [errandId])).toBe(0);
      // 같은 구하기가 진짜 사용자의 것이면 짝이 된다 (진짜와 데모만 짝이 된다)
      const me = await insertUser(t.db, { yongiName: "내용이", species: "flower" });
      const myErrand = await insertErrand(t.db, me, { kind: "buy", status: "awaiting_confirm" });
      await w.market.createWantDraft(me, myErrand, { summary: "에어팟 프로", conditions: [], ceilingAokrw: won(140_000), area: "합정", category: "" });
      await w.market.open(myErrand);
      await w.market.runMatch();
      expect(await count("select count(*)::int as n from deals where buyer_errand_id = $1", [myErrand])).toBe(1);
    });

    it("구매자 데모는 진짜 매물마다 구하기를 하나씩 건다 (두 번째 매물에도 구매자가 붙고, 다시 돌아도 늘지 않는다)", async () => {
      const w = await makeWorld(true);
      await seedDemoUsers(t.pool);
      await realListing(w, "스윙칩");
      expect(await w.driver.tick()).toMatchObject({ wants: 3 });
      w.time.now += 60_000;
      await realListing(w, "카메라 렌즈");
      expect(await w.driver.tick()).toMatchObject({ wants: 3 });
      expect(await w.driver.tick()).toMatchObject({ wants: 0 });
      const rows = (await t.pool.query("select summary, count(*)::int as n from wants where user_id = any($1::uuid[]) group by summary order by summary", [[...DEMO_BUYER_IDS]])).rows;
      expect(rows).toEqual([{ summary: "스윙칩", n: 3 }, { summary: "카메라 렌즈", n: 3 }]);
    });

    it("데모 판매자 매물의 만날 시각이 지나가면 새로 준다 (거래 제안이 시각이 없어 접히지 않게). 멀쩡하면 건드리지 않는다", async () => {
      const w = await makeWorld(true);
      await seedDemoUsers(t.pool);
      await realListing(w, "스윙칩");
      await w.driver.tick();
      expect(await w.driver.tick()).toMatchObject({ refreshed: 0 });
      const slotsOf = async (): Promise<string[]> => (await t.pool.query("select slots_json from listings where user_id = $1", [DEMO_SELLER_IDS[0]])).rows[0].slots_json as string[];
      const first = await slotsOf();
      w.time.now += 3 * 24 * 3_600_000; // 사흘 뒤: 처음의 두 시각이 모두 지났다
      expect(await w.driver.tick()).toMatchObject({ refreshed: 3 });
      const fresh = await slotsOf();
      expect(fresh).not.toEqual(first);
      expect(fresh).toEqual(demoSlots(w.time.now));
      expect(await w.driver.tick()).toMatchObject({ refreshed: 0 });
    });
  });

  describe("초안 고치기와 올려 줘 토큰 (진짜 DB, 진짜 카드와 확인 토큰)", () => {
    /** 진짜 사용자의 판매 초안 하나와 그 카드의 올려 줘 토큰 (아직 열지 않았다). */
    async function draftWithCard(w: World) {
      const userId = await insertUser(t.db, { yongiName: "내용이", species: "flower" });
      const errandId = await insertErrand(t.db, userId, { kind: "sell", status: "draft" });
      const photo = await w.market.uploadPhoto(userId, jpegWithGps());
      const listing = await w.market.createListingDraft(userId, errandId, { title: "스윙칩", body: "", photoIds: [photo.id], priceShownAokrw: won(1100), floorAokrw: won(1000), area: "합정", slots: demoSlots(T0), category: "" });
      await w.errands.applyEvent(errandId, { type: "card_issued", source: "server" });
      const card = await w.market.draftCard(errandId);
      const press = async (token: string) => w.consent.consume(token, { userId, errandId, payloadHash: w.cards.peerPayloadHash((await w.errands.find(errandId)) as never, listing.id), action: "peer" });
      return { userId, errandId, listing, token: card.consentToken as string, press };
    }

    it("고친 뒤 옛 카드의 올려 줘는 CONSENT_EXPIRED다 (고친 값을 사용자가 못 본 채 열리지 않는다). 심부름은 awaiting_confirm에서 새 카드를 다시 받고, 새 토큰은 눌러진다", async () => {
      const w = await makeWorld(true);
      const d = await draftWithCard(w);
      await w.market.patchListing(d.userId, d.listing.id, { priceShown: won(1500), floor: won(1200) });
      await expect(d.press(d.token)).rejects.toMatchObject({ code: "CONSENT_EXPIRED" });
      // 같은 심부름의 awaiting_confirm에서 card_issued로 새 카드가 나온다
      expect((await w.errands.applyEvent(d.errandId, { type: "card_issued", source: "server" })).errand.status).toBe("awaiting_confirm");
      const fresh = await w.market.draftCard(d.errandId);
      expect(fresh.consentToken).not.toBe(d.token);
      await expect(d.press(fresh.consentToken as string)).resolves.toMatchObject({ action: "peer" });
      expect((await t.pool.query("select price_shown from listings where id = $1", [d.listing.id])).rows[0].price_shown).toBe(won(1500).toString());
    });

    it("열린 매물은 고치기가 덮어쓰지 않는다: 읽은 뒤 열려 버린 경쟁(오래된 초안 읽기)도 0행이라 MARKET_LISTING_CLOSED, 값은 그대로", async () => {
      const w = await makeWorld(true);
      const d = await draftWithCard(w);
      await w.market.open(d.errandId);
      // 읽을 때는 초안이었는데 쓰기 전에 열린 경쟁을 만든다
      const stale = { ...d.listing, status: "draft" };
      const spy = vi.spyOn(w.repo, "listing").mockResolvedValueOnce(stale);
      await expect(w.market.patchListing(d.userId, d.listing.id, { priceShown: won(9999) })).rejects.toMatchObject({ code: "MARKET_LISTING_CLOSED" });
      spy.mockRestore();
      const row = (await t.pool.query("select status, price_shown, floor_enc from listings where id = $1", [d.listing.id])).rows[0];
      expect(row.status).toBe("listed");
      expect(row.price_shown).toBe(won(1100).toString());
      expect(await w.repo.updateListing(d.listing.id, { title: "바뀜" }, "draft")).toBeUndefined();
      // 열린 뒤의 올려 줘 토큰은 이미 썼으니 열린 매물을 고쳐도 토큰은 건드리지 않는다 (초안일 때만 만료시킨다)
      await w.market.patchListing(d.userId, d.listing.id, { area: "역삼" });
      expect((await t.pool.query("select area from listings where id = $1", [d.listing.id])).rows[0].area).toBe("역삼");
    });
  });
});
