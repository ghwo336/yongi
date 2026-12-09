import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger, Module } from "@nestjs/common";
import { API_ROUTES, AppError, errandRefToBytes32 } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent, ErrandChangedEvent } from "../../common/events";
import { CardsService } from "../cards/cards.service";
import type { StoredQuote } from "../cards/errand-record";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import type { JobsService } from "../jobs/jobs.service";
import { ErrandActionsController } from "./errand-actions.controller";
import { ErrandActionsService } from "./errand-actions.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ESCROW = "0x00000000000000000000000000000000000000c3" as Address;
const WON = 10n ** 18n;
const HASH = ("0x" + "ab".repeat(32)) as `0x${string}`;
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);

describe("중고 연결: peer 확인, 거절, 구매자 결제 (HTTP, 실제 Postgres, 가짜 market, 가짜 결제와 연결)", () => {
  let t: TestDb;
  let userId: string;
  let app: TestApp;
  const clock = { now: NOW, nowMs() { return this.now; } };
  let events: EventEmitter2;
  let published: ChatEvent[];
  let changed: ErrandChangedEvent[];
  let errands: ErrandsService;
  let cards: CardsService;
  let svc: ErrandActionsService;
  const market = { peerRef: vi.fn(), photosToOpen: vi.fn(), confirmPeer: vi.fn(), decline: vi.fn() };
  const connectors = { quote: vi.fn(), place: vi.fn(), status: vi.fn(), cancel: vi.fn(), refundUnplaced: vi.fn(), hold: vi.fn() };
  const payment = {
    preflight: vi.fn(),
    buildPaySign: vi.fn(),
    perTxLimit: vi.fn(),
    judge: vi.fn(),
    judgeRefund: vi.fn(),
    payeeOf: vi.fn(),
    toReceipt: vi.fn(),
    proofsOf: vi.fn(),
    refundProofsOf: vi.fn(),
    paymentStatus: vi.fn(),
  };
  const jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) };
  const users = { walletOf: async () => WALLET, pouchiWalletIdOf: async () => "w1", pouchiAppIdOf: async () => "a1", isServerPaused: async () => false, get: async () => ({ yongiName: "꽃용이" }) };

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    t = await createTestDb();
    userId = await insertUser(t.db);
    events = new EventEmitter2();
    published = [];
    changed = [];
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    events.on(EVENTS.errandChanged, (e: ErrandChangedEvent) => changed.push(e));
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    const consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs as unknown as JobsService);
    cards = new CardsService(consent, users as never, clock);
    svc = new ErrandActionsService(errands, cards, consent, payment as never, {} as never, connectors as never, users as never, {} as never, jobs as unknown as JobsService, market as never, events, clock);
    @Module({ controllers: [ErrandActionsController], providers: [{ provide: ErrandActionsService, useValue: svc }] })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser(userId, WALLET) })] });
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });
  beforeEach(() => {
    published.length = 0;
    changed.length = 0;
    for (const fn of [...Object.values(market), ...Object.values(connectors), ...Object.values(payment)]) fn.mockReset();
    market.photosToOpen.mockResolvedValue(undefined);
    market.confirmPeer.mockResolvedValue(undefined);
    market.decline.mockResolvedValue(undefined);
    jobs.enqueue.mockClear();
  });

  const confirm = (id: string, token: string) => app.call("POST", "/errands/" + id + "/confirm", { token: "tok", body: { consentToken: token } });

  /** 용이끼리 초안 카드까지 (market.draftCard가 하는 일: 토큰은 cards.peerPayloadHash의 ref에 묶인다). */
  async function peerDraft(kind: "sell" | "buy") {
    const e = await svc.createMarketErrand(userId, kind);
    expect(e.serviceId).toBe(kind === "buy" ? "market" : null);
    market.peerRef.mockResolvedValue("ref-" + e.id);
    const card = await cards.wantDraftCard(e, "ref-" + e.id, { summary: "에어팟", conditions: [], ceilingAokrw: 100_000n * WON, area: "합정" });
    await svc.issueMarketDraft(e.id, card);
    return { e, token: card.consentToken ?? "" };
  }

  it("peer 확인: 토큰을 검사하고 market.confirmPeer를 한 번 부른다. 같은 토큰을 다시 누르면 done (다시 부르지 않는다), 다른 사람 토큰과 엉뚱한 토큰은 거절", async () => {
    const { e, token } = await peerDraft("buy");
    const res = await callRoute(app, API_ROUTES.errandsConfirm, { token: "tok", params: { id: e.id }, body: { consentToken: token } });
    expect(res.data).toEqual({ next: "done" });
    expect(market.confirmPeer).toHaveBeenCalledWith(e.id, undefined);
    expect(market.peerRef).toHaveBeenCalledWith(e.id);
    const again = await callRoute(app, API_ROUTES.errandsConfirm, { token: "tok", params: { id: e.id }, body: { consentToken: token } });
    expect(again.data).toEqual({ next: "done" });
    expect(market.confirmPeer).toHaveBeenCalledTimes(1);
    const second = await peerDraft("sell");
    expect((await confirm(second.e.id, "엉뚱한 토큰")).status).toBeGreaterThanOrEqual(400);
    expect((await confirm(second.e.id, token)).status).toBeGreaterThanOrEqual(400);
    expect(market.confirmPeer).toHaveBeenCalledTimes(1);
  });

  it("매물 올리기에 사진이 0장이면 MARKET_PHOTO_REQUIRED로 거절하고 토큰은 쓰이지 않는다. 사진 id를 실어 같은 토큰으로 다시 누르면 열린다 (DR-89)", async () => {
    const { e, token } = await peerDraft("sell");
    market.photosToOpen.mockRejectedValueOnce(new AppError("MARKET_PHOTO_REQUIRED", "사진이 한 장 이상 있어야 올릴 수 있다"));
    const no = await confirm(e.id, token);
    expect(no.status).toBe(409);
    expect(JSON.stringify(no.json)).toContain("MARKET_PHOTO_REQUIRED");
    expect(market.confirmPeer).not.toHaveBeenCalled();
    market.photosToOpen.mockResolvedValueOnce(["p1"]);
    const ok = await callRoute(app, API_ROUTES.errandsConfirm, { token: "tok", params: { id: e.id }, body: { consentToken: token, photoIds: ["p1"] } });
    expect(ok.data).toEqual({ next: "done" });
    expect(market.photosToOpen).toHaveBeenLastCalledWith(e.id, ["p1"]);
    expect(market.confirmPeer).toHaveBeenCalledWith(e.id, ["p1"]);
  });

  it("peer 토큰의 내용 참조가 바뀌면(성사 제안이 와서 거래 id로) 같은 토큰은 맞지 않는다", async () => {
    const { e, token } = await peerDraft("sell");
    market.peerRef.mockResolvedValue("deal-1");
    expect((await confirm(e.id, token)).status).toBeGreaterThanOrEqual(400);
    expect(market.confirmPeer).not.toHaveBeenCalled();
  });

  it("거절: 시장 심부름은 market.decline을 부른다. 거래가 없으면 심부름이 취소, 거래를 접어 market이 다시 열었으면 그 상태를 그대로 돌려준다", async () => {
    const { e } = await peerDraft("buy");
    const res = await callRoute(app, API_ROUTES.errandsDecline, { token: "tok", params: { id: e.id } });
    expect(market.decline).toHaveBeenCalledWith(e.id);
    expect(res.data.errand.status).toBe("cancelled");

    const deal = await peerDraft("buy");
    market.decline.mockImplementation(async (id: string) => void (await errands.applyEvent(id, { type: "market_reopened", source: "server" })));
    const reopened = await callRoute(app, API_ROUTES.errandsDecline, { token: "tok", params: { id: deal.e.id } });
    expect(reopened.data.errand.status).toBe("waiting_external");
  });

  // ---------------------------------------------------------------- 구매자 결제

  const BUYER_QUOTE = (amount: bigint): StoredQuote => ({
    title: "에어팟",
    serviceName: "중고 거래",
    amountAokrw: amount.toString(),
    quoteHash: HASH,
    what: "중고 거래",
    payeeLabel: "마루 에스크로",
    lines: [{ label: "에어팟", qty: 1, unitAokrw: amount.toString(), amountAokrw: amount.toString() }],
  });

  /** market.agree가 하는 일: 구매자 심부름에 성사가 견적을 적고 결제 카드를 낸다. */
  async function payReady(amount = 95_000n * WON) {
    const e = await svc.createMarketErrand(userId, "buy");
    await errands.applyEvent(e.id, { type: "card_issued", source: "server" });
    await errands.applyEvent(e.id, { type: "market_opened", source: "server" });
    await errands.applyEvent(e.id, { type: "progressed", source: "server", substep: "matched" });
    await errands.applyEvent(e.id, { type: "card_issued", source: "server" });
    await errands.replaceQuote(e.id, BUYER_QUOTE(amount), amount);
    const current = (await errands.find(e.id))!;
    const card = await cards.confirm(current, "pay");
    await errands.setLastCard(e.id, card);
    return { e, token: card.consentToken ?? "", amount };
  }

  it("구매자 결제 확인: 연결 견적을 다시 받지 않고(연결 호출 0), 금액과 해시를 본 뒤 서명 지시가 나온다", async () => {
    const { e, token } = await payReady();
    expect((await errands.get(userId, e.id)).status).toBe("awaiting_confirm");
    payment.preflight.mockResolvedValue({ ok: true });
    payment.perTxLimit.mockResolvedValue(0n);
    payment.buildPaySign.mockResolvedValue({ kind: "sign", sign: { mode: "request", requestId: "r1", title: "t", expiresAtMs: NOW + 300_000 }, summary: [] });
    const res = await callRoute(app, API_ROUTES.errandsConfirm, { token: "tok", params: { id: e.id }, body: { consentToken: token } });
    expect(res.data.next).toBe("sign");
    expect(connectors.quote).not.toHaveBeenCalled();
    expect(connectors.hold).not.toHaveBeenCalled();
    expect(payment.preflight).toHaveBeenCalledWith(expect.objectContaining({ amountAokrw: 95_000n * WON, quoteHash: HASH, serviceId: "market" }));
    expect((await errands.get(userId, e.id)).status).toBe("running");
  });

  it("구매자 결제: 심부름 금액과 견적 금액이 다르면 서명 지시 없이 멈춘다 (INTERNAL)", async () => {
    const { e, token } = await payReady();
    await errands.replaceQuote(e.id, BUYER_QUOTE(1n * WON), 95_000n * WON);
    const res = await confirm(e.id, token);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(payment.buildPaySign).not.toHaveBeenCalled();
    expect(connectors.quote).not.toHaveBeenCalled();
  });

  it("체인 로그: 중고 구매의 paid는 판정으로 적용되고 접수(place)는 하지 않는다 (market이 errand.changed로 에스크로를 연다). refunded도 적용된다", async () => {
    const { e, token } = await payReady();
    payment.preflight.mockResolvedValue({ ok: true });
    payment.perTxLimit.mockResolvedValue(0n);
    payment.buildPaySign.mockResolvedValue({ kind: "sign", sign: { mode: "request", requestId: "r1", title: "t", expiresAtMs: NOW + 300_000 }, summary: [] });
    await confirm(e.id, token);
    payment.judge.mockResolvedValue({ outcome: "confirmed", txHash: HASH, logIndex: 1, blockNumber: 7n, paidAtMs: NOW, payee: ESCROW, checked: { permission: true } });
    payment.toReceipt.mockReturnValue({ ok: true });
    payment.proofsOf.mockReturnValue([]);
    await svc.onChainLog(e.id, "paid");
    expect(payment.judge).toHaveBeenCalledWith(expect.objectContaining({ serviceId: "market", amountAokrw: 95_000n * WON, quoteHash: HASH, errandRef: errandRefToBytes32(e.id) }));
    expect((await errands.get(userId, e.id)).status).toBe("waiting_external");
    expect(changed.some((c) => c.errandId === e.id && c.eventType === "paid")).toBe(true);
    expect(connectors.place).not.toHaveBeenCalled();
    expect(connectors.status).not.toHaveBeenCalled();
    await svc.pollStatus(e.id);
    expect(connectors.status).not.toHaveBeenCalled();

    // 환불(구매자에게 돌려줌): 같은 판정 길
    payment.paymentStatus.mockResolvedValue("refunded");
    payment.judgeRefund.mockResolvedValue({ outcome: "confirmed", txHash: ("0x" + "cd".repeat(32)) as `0x${string}`, logIndex: 2, amountAokrw: 95_000n * WON, atMs: NOW });
    payment.payeeOf.mockResolvedValue(ESCROW);
    payment.refundProofsOf.mockReturnValue([]);
    await svc.onChainLog(e.id, "refunded");
    expect(changed.some((c) => c.errandId === e.id && c.eventType === "refunded")).toBe(true);
    expect((await errands.get(userId, e.id)).status).toBe("cancelled");
  });

  it("구하기 초안(견적 없음)에 온 체인 로그는 무시한다", async () => {
    const { e } = await peerDraft("buy");
    await svc.onChainLog(e.id, "paid");
    expect(payment.judge).not.toHaveBeenCalled();
  });
});
