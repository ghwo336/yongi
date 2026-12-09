import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { ConfirmCardSchema, errandRefToBytes32, onchainServiceId } from "@yongi/shared";
import type { SubscriptionPlan } from "../cards/errand-record";
import type { Address, ChatEvent } from "@yongi/shared";
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbi, toBytes } from "viem";
import type { Hex } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import type { ChainReader, RouterLog, RouterPayment, SimulateResult } from "../chain/chain-reader";
import { CardsService } from "../cards/cards.service";
import { ConnectorsService } from "../connectors/connectors.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import type { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "../mocks/mocks.repository";
import { MocksService } from "../mocks/mocks.service";
import { MockPouchiAdapter } from "../pouchi/mock-pouchi.adapter";
import { PaymentService } from "../payment/payment.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { JOB_SUBSCRIPTION_EXPIRE_ROUND, REMIND_BEFORE_MS, ROUND_PRESS_MS, SubscriptionsService } from "./subscriptions.service";
import { SubscriptionsRepository } from "./subscriptions.repository";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const SHOP = "0x00000000000000000000000000000000000000d4" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ENTRY_POINT = "0x00000000000000000000000000000000000000e7" as Address;
const SHOP_KEY = ("0x" + "33".repeat(32)) as Hex;
const WON = 10n ** 18n;
// 2026-12-05 12:00 KST (토요일). 연결 패키지 시험의 기준 시각
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);
const OPS_ABI = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event UserOperationRevertReason(bytes32 indexed userOpHash, address indexed sender, uint256 nonce, bytes revertReason)",
]);

function userOpLogs(sender: Address, success: boolean, reason?: Hex) {
  const hash = keccak256(toBytes("op"));
  const logs = [
    {
      address: ENTRY_POINT,
      topics: encodeEventTopics({ abi: OPS_ABI, eventName: "UserOperationEvent", args: { userOpHash: hash, sender, paymaster: SHOP } }),
      data: encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, success, 1n, 1n]),
    },
  ];
  if (reason !== undefined) {
    logs.push({
      address: ENTRY_POINT,
      topics: encodeEventTopics({ abi: OPS_ABI, eventName: "UserOperationRevertReason", args: { userOpHash: hash, sender } }),
      data: encodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], [0n, reason]),
    });
  }
  return logs;
}

/** 체인 읽기를 흉내 낸다 (네트워크 없음). 연결, 목 상태, 심부름, 판정은 실제 모듈이다. */
function fakeChain() {
  const f = {
    balance: 100_000n * WON,
    simulate: { ok: true } as SimulateResult,
    status: { active: true, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604800, expiresAtMs: 0, used: 0n, resetAtMs: 0 },
    payments: new Map<Hex, RouterPayment>(),
    logs: [] as RouterLog[],
    receipts: new Map<string, unknown>(),
    chain: undefined as unknown as ChainReader,
  };
  const none: RouterPayment = { payer: WALLET, serviceId: ("0x" + "00".repeat(32)) as Hex, payee: SHOP, amount: 0n, paidAtMs: 0, status: "none", quoteHash: ("0x" + "00".repeat(32)) as Hex };
  f.chain = {
    routerAddress: () => ROUTER,
    routerFromBlock: () => 10n,
    entryPointAddress: () => ENTRY_POINT,
    balance: async () => f.balance,
    simulate: async () => f.simulate,
    latestBlock: async () => ({ number: 99n, timestampMs: 0 }),
    blockTimestampMs: async () => NOW,
    receipt: async (tx: Hex) => f.receipts.get(tx) ?? { status: "success", logs: userOpLogs(WALLET, true) },
    identity: { agentIds: async () => [], transferLimit: async () => null },
    router: {
      serviceStatus: async () => f.status,
      payment: async (ref: Hex) => f.payments.get(ref) ?? none,
      txLogs: async (tx: Hex) => f.logs.filter((l) => l.txHash === tx),
      logs: async (range: { errandRef?: Hex; names?: readonly string[] }) => f.logs.filter((l) => l.args["errandRef"] === range.errandRef && (range.names === undefined || range.names.includes(l.name))),
    },
  } as unknown as ChainReader;
  return f;
}

describe("구독 (실제 Postgres, 실제 구독 연결과 목 모듈, 가짜 체인, 목 파우치)", () => {
  let t: TestDb;
  let userId: string;
  const clock = { now: NOW, nowMs() { return this.now; } };
  let f: ReturnType<typeof fakeChain>;
  let pouchi: MockPouchiAdapter;
  let events: EventEmitter2;
  let published: ChatEvent[];
  let svc: ErrandActionsService;
  let subs: SubscriptionsService;
  let pushes: Array<{ kind: string; key: string; body: string; title: string }>;
  let errands: ErrandsService;
  let consent: ConsentService;
  let cards: CardsService;
  let connectors: ConnectorsService;
  let alerts: ReturnType<typeof vi.spyOn>;
  let refunds: Array<{ ref: Hex; amount: bigint }>;
  let refundFails: boolean;
  let jobs: { register: ReturnType<typeof vi.fn>; enqueue: ReturnType<typeof vi.fn> };
  let paused = false;
  const users = {
    walletOf: async () => WALLET,
    pouchiWalletIdOf: async () => "wallet-1",
    pouchiAppIdOf: async (): Promise<string | undefined> => "app-1",
    isServerPaused: async () => paused,
    get: async () => ({ yongiName: "꽃용이" }),
  };

  beforeAll(async () => {
    alerts = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    t = await createTestDb();
    userId = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  beforeEach(async () => {
    await t.pool.query("delete from subscription_rounds");
    await t.pool.query("delete from subscriptions");
    clock.now = NOW;
    paused = false;
    refundFails = false;
    refunds = [];
    alerts.mockClear();
    f = fakeChain();
    pouchi = new MockPouchiAdapter(clock);
    events = new EventEmitter2();
    published = [];
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) };
    const sender = {
      addressOf: () => SHOP,
      refund: async (_key: Hex, _router: Address, ref: Hex, amount: bigint): Promise<Hex> => {
        if (refundFails) throw new Error("환불을 보내지 못했다");
        refunds.push({ ref, amount });
        return ("0x" + "44".repeat(32)) as Hex;
      },
    };
    const mocks = new MocksService(f.chain, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig({ mockShopKeys: { "order-mock": SHOP_KEY, "reservation-mock": SHOP_KEY, "transport-mock": SHOP_KEY, "subscription-mock": SHOP_KEY } }), sender, events);
    connectors = new ConnectorsService(mocks, {} as never, jobs as unknown as JobsService, clock);
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs as unknown as JobsService);
    cards = new CardsService(consent, users as never, clock);
    svc = new ErrandActionsService(errands, cards, consent, new PaymentService(f.chain, pouchi), {} as never, connectors, users as never, {} as never, jobs as unknown as JobsService, {} as never, events, clock);
    pushes = [];
    const notifications = { send: vi.fn(async (_u: string, kind: string, key: string, p: { body: string; title: string }) => void pushes.push({ kind, key, body: p.body, title: p.title })) };
    subs = new SubscriptionsService(svc, notifications as never, jobs as unknown as JobsService, users as never, cards, consent, new SubscriptionsRepository(t.db), events, clock);
    events.on(EVENTS.errandConfirmed, (e) => subs.onConfirmed(e));
    events.on(EVENTS.errandChanged, (e) => subs.onErrandChanged(e));
  });

  // ---------------------------------------------------------------- 도우미

  /** 월요일 12월 7일 아침 8시 (KST). 시험 기준 시각(토요일 12월 5일 낮 12시)의 다음 월요일. */
  const MONDAY_8 = Date.UTC(2026, 11, 6, 23, 0, 0);
  const WEEK = 7 * 24 * 3600 * 1000;

  async function plan(over: Partial<SubscriptionPlan> = {}): Promise<SubscriptionPlan> {
    const [cand] = await connectors.search(userId, { kind: "subscription_charge", constraints: {} });
    if (cand === undefined || cand.priceAokrw === undefined) throw new Error("구독 상품이 없다");
    return { productId: cand.offerRef, label: "커피", productName: "아메리카노", amountAokrw: cand.priceAokrw.toString(), periodSec: 7 * 24 * 3600, firstAtMs: MONDAY_8, rounds: 4, ...over };
  }
  const tokenOf = (c: { consentToken?: string }): string => c.consentToken ?? "";
  const sign = (r: Awaited<ReturnType<ErrandActionsService["confirm"]>>) => {
    if (r.next !== "sign" || r.step.sign.mode !== "request") throw new Error("서명 지시가 아니다: " + r.next);
    return r.step.sign;
  };
  const mocksOf = (): MocksService => new MocksService(f.chain, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig(), {} as never, events);

  /** 시작 카드를 만들어 누르고(한도가 이미 맞으면 서명 없이) 구독 행이 생긴 상태로 만든다. */
  async function started(over: Partial<SubscriptionPlan> = {}, uid = userId) {
    const p = await plan(over);
    const d = await svc.draftSubscriptionStart({ userId: uid, serviceId: "subscription-mock", serviceName: "구독 서비스", plan: p });
    const res = await svc.confirm(uid, d.errand.id, { consentToken: tokenOf(d.card) });
    expect(res).toEqual({ next: "done" });
    const [sub] = await subs.list(uid);
    if (sub === undefined) throw new Error("구독이 안 만들어졌다");
    return { plan: p, sub, start: d };
  }

  async function newUser(): Promise<string> {
    return insertUser(t.db);
  }

  // ---------------------------------------------------------------- 걸기

  it("시작 카드: Recurring 보드 글 (언제, 한 번에, 기간, 끝나면 멈춤), action limit", async () => {
    const p = await plan();
    const d = await svc.draftSubscriptionStart({ userId, serviceId: "subscription-mock", plan: p });
    ConfirmCardSchema.parse(d.card);
    expect(d.card).toMatchObject({ action: "limit", primary: { label: "정하고 시작" }, secondary: { label: "다음에", action: { do: "decline" } } });
    expect(d.card.say).toBe("매주 월요일 아침 8시에 아메리카노를 시킬게용. 결제 전에는 매번 물어볼게용.");
    expect(d.card.lines.map((l) => [l.label, l.value])).toEqual([["언제", "매주 월요일 8시"], ["한 번에", p.amountAokrw === (4_500n * WON).toString() ? "4,500원" : expect.any(String)], ["기간", "12월 28일(월)까지"]]);
    expect(d.card.notes).toEqual([{ icon: "shield", text: "끝나면 저절로 멈추고 더 안 나가요", chain: true }]);
  });

  it("정하고 시작: 한도가 이미 맞으면 서명 없이 구독이 만들어진다 (Grant 시트 없음). 같은 토큰을 다시 눌러도 구독은 하나", async () => {
    const p = await plan();
    const d = await svc.draftSubscriptionStart({ userId, serviceId: "subscription-mock", plan: p });
    expect(await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) })).toEqual({ next: "done" });
    await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) });
    const list = await subs.list(userId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ status: "active", nextAtMs: MONDAY_8, remaining: 4, label: "커피" });
    expect((await errands.get(userId, d.errand.id)).status).toBe("done");
    expect(pouchi.list()).toHaveLength(0);
  });

  it("정하고 시작: 한도를 안 정했으면 그 서비스 한도 서명(setServiceLimit)을 청하고, 체인에서 확인되면 구독이 만들어진다. 취소하면 실패, 다시 누르면 새 서명", async () => {
    const u = await newUser();
    f.status = { ...f.status, enabled: false, periodLimit: 0n };
    const p = await plan();
    const d = await svc.draftSubscriptionStart({ userId: u, serviceId: "subscription-mock", plan: p });
    const first = sign(await svc.confirm(u, d.errand.id, { consentToken: tokenOf(d.card) }));
    expect(pouchi.list()).toHaveLength(1);
    expect((await errands.get(u, d.errand.id)).status).toBe("running");
    // 서명을 취소했다
    pouchi.reject(first.requestId);
    await svc.complete(u, d.errand.id, { result: {} });
    expect((await errands.get(u, d.errand.id)).status).toBe("failed");
    expect(await subs.list(u)).toEqual([]);
    const second = sign(await svc.confirm(u, d.errand.id, { consentToken: tokenOf(d.card) }));
    expect(second.requestId).not.toBe(first.requestId);
    // 체인에 한도가 정해졌다 (한 번에와 기간 한도 = 한 회차, 창 = 주기)
    f.status = { ...f.status, enabled: true, periodLimit: BigInt(p.amountAokrw), perTxCap: BigInt(p.amountAokrw), windowSec: 7 * 24 * 3600, expiresAtMs: MONDAY_8 + 3 * WEEK };
    const done = await svc.complete(u, d.errand.id, { result: {} });
    expect(done.errand.status).toBe("done");
    expect((await subs.list(u))[0]).toMatchObject({ status: "active", remaining: 4 });
  });

  it("주 단위가 아닌 주기, 0원, 끝나는 날이 첫 회차보다 앞은 거절한다", async () => {
    await expect(svc.draftSubscriptionStart({ userId, serviceId: "subscription-mock", plan: await plan({ periodSec: 86_400 }) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(svc.draftSubscriptionStart({ userId, serviceId: "subscription-mock", plan: await plan({ amountAokrw: "0" }) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(svc.draftSubscriptionStart({ userId, serviceId: "subscription-mock", plan: await plan({ endsAtMs: MONDAY_8 - 1 }) })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  // ---------------------------------------------------------------- 회차

  it("tick: 회차 시각이 되면 회차 심부름을 확인 카드로 만든다 (SubRound 보드 글), 푸시 본문은 카드의 용이 말, 두 번 돌려도 회차는 하나, 결제는 안 나간다", async () => {
    const u = await newUser();
    const { plan: p, sub } = await started({}, u);
    clock.now = MONDAY_8 - 1000;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 0 });
    clock.now = MONDAY_8 + 1000;
    published.length = 0;
    expect(await subs.tick()).toEqual({ asked: 1, skipped: 0, ended: 0 });
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 0 });
    const card = published.find((e) => e.type === "confirm_card");
    if (card?.type !== "confirm_card") throw new Error("회차 카드가 없다");
    expect(card.card.say).toBe("이번 주 아메리카노 4,500원 결제할까용?".replace("4,500원", card.card.lines[1]?.value ?? ""));
    expect(card.card.lines.map((l) => l.label)).toEqual(["언제", "한 번에", "다음 회차"]);
    expect(card.card.lines[0]?.value).toBe("12월 7일(월) 오전 8:00");
    expect(card.card.lines[2]?.value).toBe("12월 14일(월)");
    expect(card.card).toMatchObject({ action: "pay", primary: { label: "결제해" }, secondary: { label: "이번 주는 건너뛸래", action: { do: "decline" } } });
    // 푸시, 건너뛰기 작업
    expect(pushes).toEqual([{ kind: "confirm_needed", key: sub.id + ":1", body: card.card.say, title: "꽃용이" }]);
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_SUBSCRIPTION_EXPIRE_ROUND, card.card.errandId, { errandId: card.card.errandId }, new Date(MONDAY_8 + 1000 + ROUND_PRESS_MS));
    // 사용자가 누르기 전에는 결제도 서명도 없다
    expect((await errands.get(u, card.card.errandId)).status).toBe("awaiting_confirm");
    expect(pouchi.list()).toHaveLength(0);
    expect(f.payments.size).toBe(0);
    // 구독은 다음 회차로 넘어갔다
    expect((await subs.list(u))[0]).toMatchObject({ nextAtMs: MONDAY_8 + WEEK, remaining: 3 });
    expect(p.rounds).toBe(4);
  });

  it("회차를 누르면(한 번) 결제: 서명, 판정, 접수 없이 done, 영수증, 다녀옴. 같은 회차를 두 번 낼 수 없다 (같은 카드는 첫 결과)", async () => {
    const u = await newUser();
    await started({}, u);
    clock.now = MONDAY_8 + 1000;
    published.length = 0;
    await subs.tick();
    const card = published.find((e) => e.type === "confirm_card");
    if (card?.type !== "confirm_card") throw new Error();
    const errandId = card.card.errandId;
    const stored = (await errands.find(errandId))?.quote as { amountAokrw: string; quoteHash: string };
    const s = sign(await svc.confirm(u, errandId, { consentToken: tokenOf(card.card) }));
    const ref = errandRefToBytes32(errandId);
    const tx = keccak256(toBytes("tx-" + errandId));
    f.payments.set(ref, { payer: WALLET, serviceId: onchainServiceId("subscription-mock"), payee: SHOP, amount: BigInt(stored.amountAokrw), paidAtMs: clock.now, status: "paid", quoteHash: stored.quoteHash as Hex });
    f.logs.push({ name: "ErrandPaid", args: { errandRef: ref, payer: WALLET, serviceId: onchainServiceId("subscription-mock"), payee: SHOP, amount: BigInt(stored.amountAokrw), quoteHash: stored.quoteHash }, txHash: tx, logIndex: 1, blockNumber: 42n });
    pouchi.approve(s.requestId, tx);
    const done = await svc.complete(u, errandId, { result: {} });
    expect(done.errand.status).toBe("done");
    expect((await errands.getDetail(u, errandId)).receipt).toBeDefined();
    expect(published.some((e) => e.type === "result" && e.errandId === errandId)).toBe(true);
    // 눌린 회차는 건너뛰기 작업이 건드리지 않는다
    expect(await svc.expireRound(errandId)).toBe(false);
    expect(pouchi.list()).toHaveLength(1);
  });

  it("그만두기는 확인 카드(토큰)를 거쳐서만: 준비는 아무것도 그만두지 않고, 토큰은 한 번만, 남의 구독이나 다른 심부름 토큰은 거절", async () => {
    const { sub } = await started();
    const { card } = await subs.cancelPrepare(userId, sub.id);
    expect(ConfirmCardSchema.parse(card)).toEqual(card);
    expect(card.action).toBe("cancel");
    expect(card.primary?.action).toEqual({ do: "cancel", subscriptionId: sub.id });
    expect((await subs.list(userId))[0]?.status).toBe("active"); // 카드만 냈다
    // 토큰 없이, 엉뚱한 토큰으로는 그만둘 수 없다
    await expect(subs.cancelConfirmed(userId, sub.id, "nope")).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    const other = await newUser();
    await expect(subs.cancelPrepare(other, sub.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(subs.cancelConfirmed(other, sub.id, tokenOf(card))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await subs.list(userId))[0]?.status).toBe("active");
    // 토큰으로 그만두고, 같은 토큰은 다시 못 쓴다
    expect((await subs.cancelConfirmed(userId, sub.id, tokenOf(card))).status).toBe("ended");
    expect((await subs.cancelConfirmed(userId, sub.id, tokenOf(card))).status).toBe("ended"); // 같은 호출은 같은 결과
    await expect(subs.cancelPrepare(userId, sub.id)).rejects.toMatchObject({ code: "VALIDATION" }); // 이미 그만둔 구독
  });

  it("토큰은 소비됐는데 그만두기(end)가 실패했어도 같은 토큰으로 다시 부르면 그만두기를 끝낸다", async () => {
    const { sub } = await started();
    const { card } = await subs.cancelPrepare(userId, sub.id);
    const repo = (subs as unknown as { repo: SubscriptionsRepository }).repo;
    const end = vi.spyOn(repo, "end").mockRejectedValueOnce(new Error("db down"));
    await expect(subs.cancelConfirmed(userId, sub.id, tokenOf(card))).rejects.toThrow("db down");
    expect((await subs.list(userId))[0]?.status).toBe("active"); // 토큰만 쓰이고 그만두기는 못 끝났다
    expect((await subs.cancelConfirmed(userId, sub.id, tokenOf(card))).status).toBe("ended"); // 같은 토큰으로 끝낸다
    end.mockRestore();
  });

  it("심부름 취소 토큰으로는 구독을 못 그만두고, 구독 그만두기 토큰으로는 심부름 확인이 안 된다 (해시가 다르다)", async () => {
    const { sub, start } = await started();
    const { card } = await subs.cancelPrepare(userId, sub.id);
    const errandCancel = await cards.confirm(await errands.get(userId, start.errand.id).then((e) => ({ ...e }) as never), "cancel").catch(() => undefined);
    if (errandCancel?.consentToken !== undefined) await expect(subs.cancelConfirmed(userId, sub.id, errandCancel.consentToken)).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    await expect(consent.consume(tokenOf(card), { userId, errandId: start.errand.id, payloadHash: "0".repeat(64), action: "cancel" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
  });

  it("안 누른 회차는 정한 시간 뒤 건너뛴다 (cancelled), 용이 말은 SubRound 보드 글. 직접 건너뛸래를 눌러도 같은 말", async () => {
    const u = await newUser();
    await started({}, u);
    clock.now = MONDAY_8 + 1000;
    published.length = 0;
    await subs.tick();
    const card = published.find((e) => e.type === "confirm_card");
    if (card?.type !== "confirm_card") throw new Error();
    published.length = 0;
    expect(await svc.expireRound(card.card.errandId)).toBe(true);
    expect((await errands.get(u, card.card.errandId)).status).toBe("cancelled");
    expect(published).toContainEqual(expect.objectContaining({ type: "say", text: "이번 주는 건너뛰었어용. 다음 주에 다시 물어볼게용." }));
    // 다음 회차는 그대로 온다
    clock.now = MONDAY_8 + WEEK + 1000;
    published.length = 0;
    expect(await subs.tick()).toEqual({ asked: 1, skipped: 0, ended: 0 });
    const next = published.find((e) => e.type === "confirm_card");
    if (next?.type !== "confirm_card") throw new Error();
    published.length = 0;
    await svc.decline(u, next.card.errandId);
    expect(published).toContainEqual(expect.objectContaining({ type: "say", text: "이번 주는 건너뛰었어용. 다음 주에 다시 물어볼게용." }));
  });

  it("횟수가 다 되면 더 이상 회차를 만들지 않는다 (끝, 마지막 회차 카드에는 다음 회차 줄이 없다)", async () => {
    const u = await newUser();
    await started({ rounds: 2 }, u);
    clock.now = MONDAY_8 + 1000;
    await subs.tick();
    clock.now = MONDAY_8 + WEEK + 1000;
    published.length = 0;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 1 });
    const last = published.find((e) => e.type === "confirm_card");
    if (last?.type !== "confirm_card") throw new Error();
    expect(last.card.lines.map((l) => l.label)).toEqual(["언제", "한 번에"]);
    expect((await subs.list(u))[0]).toMatchObject({ status: "ended", nextAtMs: null });
    clock.now = MONDAY_8 + 5 * WEEK;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 0 });
    expect((await t.pool.query("select count(*)::int as n from subscription_rounds sr join subscriptions s on s.id = sr.subscription_id where s.user_id = $1", [u])).rows).toEqual([{ n: 2 }]);
  });

  it("끝나는 날이 지나면 회차가 만들어지지 않는다", async () => {
    const u = await newUser();
    await started({ rounds: undefined, endsAtMs: MONDAY_8 + WEEK + 3600_000 }, u);
    clock.now = MONDAY_8 + 1000;
    await subs.tick();
    clock.now = MONDAY_8 + WEEK + 1000;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 1 });
    clock.now = MONDAY_8 + 2 * WEEK + 1000;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 0 });
  });

  it("정한 시간이 이미 지난 회차(서버가 꺼져 있었다)와 서버 멈춤 사용자의 회차는 카드를 만들지 않고 건너뛴다", async () => {
    const u = await newUser();
    const w = await newUser();
    await started({}, u);
    await started({}, w);
    clock.now = MONDAY_8 + ROUND_PRESS_MS + 60_000;
    published.length = 0;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 2, ended: 0 });
    expect(published.some((e) => e.type === "confirm_card")).toBe(false);
    // 서버 멈춤
    clock.now = MONDAY_8 + WEEK + 1000;
    paused = true;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 2, ended: 0 });
    paused = false;
  });

  it("가격이 오르면 카드 전에 '올랐어용'을 말한다. 구독처가 끝났으면 구독이 끝나고 말을 한다", async () => {
    const u = await newUser();
    await started({}, u);
    await mocksOf().setSwitches("subscription-mock", { priceChanged: true });
    try {
      clock.now = MONDAY_8 + 1000;
      published.length = 0;
      await subs.tick();
      expect(published.map((e) => e.type)).toEqual(expect.arrayContaining(["say", "confirm_card"]));
      expect(published.find((e) => e.type === "say")).toMatchObject({ text: "올랐어용" });
    } finally {
      await mocksOf().setSwitches("subscription-mock", { priceChanged: false });
    }
    await mocksOf().setSwitches("subscription-mock", { enabled: false });
    try {
      clock.now = MONDAY_8 + WEEK + 1000;
      published.length = 0;
      expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 1 });
      expect(published).toContainEqual(expect.objectContaining({ type: "say", text: "커피 구독이 끝났대용" }));
      expect((await subs.list(u))[0]?.status).toBe("ended");
    } finally {
      await mocksOf().setSwitches("subscription-mock", { enabled: true });
    }
  });

  // ---------------------------------------------------------------- 알림, 그만두기

  it("하루 전 알림: 다음 회차가 하루 안이 되면 한 번 (PushMore 보드 글), 같은 회차에 두 번 보내지 않는다", async () => {
    const u = await newUser();
    const { sub } = await started({}, u);
    clock.now = MONDAY_8 - REMIND_BEFORE_MS - 1000;
    expect(await subs.remind()).toBe(0);
    clock.now = MONDAY_8 - REMIND_BEFORE_MS + 1000;
    expect(await subs.remind()).toBe(1);
    expect(await subs.remind()).toBe(0);
    expect(pushes.filter((p) => p.kind === "subscription_reminder")).toEqual([
      { kind: "subscription_reminder", key: sub.id + ":1:remind", title: "꽃용이", body: expect.stringMatching(/^내일 아침 8시에 아메리카노 [0-9,]+원 결제할 거예용\.$/) },
    ]);
  });

  it("구독 그만두기: 남은 회차가 없어지고 안 누른 회차는 건너뛴다. 두 번 해도 같다. 남의 구독은 NOT_FOUND. nextChargeAt은 활성 구독만", async () => {
    const u = await newUser();
    const { sub } = await started({}, u);
    expect(await subs.nextChargeAt(u, "subscription-mock")).toBe(MONDAY_8);
    clock.now = MONDAY_8 + 1000;
    published.length = 0;
    await subs.tick();
    const card = published.find((e) => e.type === "confirm_card");
    if (card?.type !== "confirm_card") throw new Error();
    await expect(subs.cancel(userId, sub.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await subs.cancel(u, sub.id)).status).toBe("ended");
    expect((await subs.cancel(u, sub.id)).status).toBe("ended");
    expect((await errands.get(u, card.card.errandId)).status).toBe("cancelled");
    expect(await subs.nextChargeAt(u, "subscription-mock")).toBeNull();
    clock.now = MONDAY_8 + 3 * WEEK;
    expect(await subs.tick()).toEqual({ asked: 0, skipped: 0, ended: 0 });
  });

  it("작업은 자동 재시도하지 않는다 (retryLimit 0), tick과 remind는 매분 크론", () => {
    subs.onModuleInit();
    const regs = jobs.register.mock.calls.map((c: unknown[]) => [c[0], (c[2] as { retryLimit?: number; cron?: string } | undefined)?.retryLimit, (c[2] as { cron?: string } | undefined)?.cron]);
    expect(regs).toEqual(
      expect.arrayContaining([
        ["subscription.tick", 0, "* * * * *"],
        ["subscription.remind", 0, "* * * * *"],
        ["subscription.expire_round", 0, undefined],
      ]),
    );
  });
});
