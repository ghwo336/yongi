import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { AppError, errandRefToBytes32, onchainServiceId } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { encodeAbiParameters, encodeErrorResult, encodeEventTopics, keccak256, parseAbi, toBytes } from "viem";
import type { Hex } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import { ERRAND_ROUTER_ABI } from "../chain/abi";
import type { ChainReader, RouterLog, RouterPayment, SimulateResult } from "../chain/chain-reader";
import { decodeChainError } from "../chain/decode-chain-error";
import { CardsService } from "../cards/cards.service";
import type { StoredQuote } from "../cards/errand-record";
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
import { ErrandActionsService, JOB_PLACE_RECOVER, JOB_REFUND_WATCH, JOB_SIGN_WATCH } from "./errand-actions.service";
import type { PortQuote } from "./connector-port";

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

describe("결제 흐름 검토 반영 (실제 Postgres, 실제 연결과 목 모듈, 가짜 체인, 목 파우치)", () => {
  let t: TestDb;
  let userId: string;
  const clock = { now: NOW, nowMs() { return this.now; } };
  let f: ReturnType<typeof fakeChain>;
  let pouchi: MockPouchiAdapter;
  let events: EventEmitter2;
  let published: ChatEvent[];
  let svc: ErrandActionsService;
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

  beforeEach(() => {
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
    const mocks = new MocksService(f.chain, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig({ mockShopKeys: { "order-mock": SHOP_KEY, "reservation-mock": SHOP_KEY, "transport-mock": SHOP_KEY } }), sender, events);
    connectors = new ConnectorsService(mocks, {} as never, jobs as unknown as JobsService, clock);
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs as unknown as JobsService);
    cards = new CardsService(consent, users as never, clock);
    svc = new ErrandActionsService(errands, cards, consent, new PaymentService(f.chain, pouchi), {} as never, connectors, users as never, {} as never, jobs as unknown as JobsService, {} as never, events, clock);
  });

  // ---------------------------------------------------------------- 도우미

  const storedOf = (q: PortQuote, over: Partial<StoredQuote>): StoredQuote => ({
    title: "시험 심부름",
    serviceName: "서비스",
    amountAokrw: q.amountAokrw.toString(),
    quoteHash: q.quoteHash,
    expiresAtMs: q.expiresAtMs,
    offerRef: q.offerRef,
    lines: q.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
    ...over,
  });

  async function orderDraft(over: Partial<StoredQuote> = {}) {
    const params = { kind: "order", qty: 2, optionIds: [] };
    const q = await connectors.quote(userId, "order-mock", "gimbap", params as never);
    return svc.draft({ userId, kind: "order", serviceId: "order-mock", quote: storedOf(q, { title: "점심, 김밥", serviceName: "주문 서비스", quoteParams: params, ...over }) });
  }

  function chainPaid(errandId: string, serviceId: string, tx?: Hex): Hex {
    const stored = errandsStored[errandId];
    if (stored === undefined) throw new Error("저장된 견적을 모른다");
    const ref = errandRefToBytes32(errandId);
    const hash = tx ?? keccak256(toBytes("tx-" + errandId));
    f.payments.set(ref, { payer: WALLET, serviceId: onchainServiceId(serviceId), payee: SHOP, amount: BigInt(stored.amountAokrw), paidAtMs: NOW, status: "paid", quoteHash: stored.quoteHash as Hex });
    f.logs.push({
      name: "ErrandPaid",
      args: { errandRef: ref, payer: WALLET, serviceId: onchainServiceId(serviceId), payee: SHOP, amount: BigInt(stored.amountAokrw), quoteHash: stored.quoteHash },
      txHash: hash,
      logIndex: 1,
      blockNumber: 42n,
    });
    return hash;
  }
  const errandsStored: Record<string, StoredQuote> = {};
  async function remember(errandId: string): Promise<void> {
    errandsStored[errandId] = (await errands.find(errandId))?.quote as StoredQuote;
  }

  const sign = (r: Awaited<ReturnType<ErrandActionsService["confirm"]>>) => {
    if (r.next !== "sign" || r.step.sign.mode !== "request") throw new Error("서명 지시가 아니다: " + r.next);
    return r.step.sign;
  };
  const tokenOf = (card: { consentToken?: string }): string => card.consentToken ?? "";

  // ---------------------------------------------------------------- 1. 견적 다시 확인

  it("1. 견적 다시 확인은 금액과 줄만 견준다: 실제 주문 연결, 시계가 움직여 만료 시각(해시)이 달라져도 새 카드가 아니라 서명 지시, 서명은 카드의 해시", async () => {
    const { errand, card } = await orderDraft();
    const before = (await errands.get(userId, errand.id)).quote as StoredQuote;
    clock.now = NOW + 4 * 60_000; // 토큰은 5분: 아직 살아 있다. 연결의 새 견적은 만료 시각이 달라 해시가 다르다
    const res = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    sign(res);
    const after = (await errands.get(userId, errand.id)).quote as StoredQuote;
    expect(after.quoteHash).toBe(before.quoteHash);
    expect(after.expiresAtMs).toBe(before.expiresAtMs);
  });

  it("1. 가격이 실제로 바뀌면(연결 스위치) 새 카드, 새 견적, '가격이 바뀌었어용'과 카드가 대화 기록으로 간다", async () => {
    const { errand, card } = await orderDraft();
    await new MocksService(f.chain, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig(), {} as never, events).setSwitches("order-mock", { priceChanged: true });
    try {
      const res = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
      expect(res.next).toBe("new_card");
      expect(published.map((e) => e.type)).toEqual(["say", "confirm_card"]);
      expect(published[0]).toMatchObject({ text: "가격이 바뀌었어용" });
      expect((await errands.get(userId, errand.id)).amountAokrw).toBeGreaterThan(7_000n * WON);
    } finally {
      await new MocksService(f.chain, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig(), {} as never, events).setSwitches("order-mock", { priceChanged: false });
    }
  });

  // ---------------------------------------------------------------- 2. 처음 쓰는 서비스

  it("2. 처음 쓰는 서비스: 컨트랙트는 기간 한도 검사 앞에서 ServiceDisabled로 되돌린다. 기간 한도가 0이면 막힘이 아니라 grant", async () => {
    f.status = { ...f.status, enabled: false, periodLimit: 0n };
    const revert = encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ServiceDisabled", args: [onchainServiceId("order-mock")] });
    const decoded = decodeChainError(revert);
    expect(decoded.code).toBe("CHAIN_SERVICE_DISABLED");
    f.simulate = { ok: false, error: decoded };
    const { errand, card } = await orderDraft();
    expect(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).toEqual({ next: "grant", serviceId: "order-mock" });
    expect((await errands.get(userId, errand.id)).status).toBe("awaiting_confirm");
  });

  it("2. 사용자가 서비스를 끈 경우(기간 한도가 있음)는 grant가 아니라 막힘 카드", async () => {
    f.status = { ...f.status, enabled: false, periodLimit: 100_000n * WON };
    f.simulate = { ok: false, error: decodeChainError(encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ServiceDisabled", args: [onchainServiceId("order-mock")] })) };
    const { errand, card } = await orderDraft();
    expect((await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).next).toBe("blocked");
  });

  // ---------------------------------------------------------------- 3. 거절, 기한 지남 뒤 다시 누름

  it("3. 거절 뒤 같은 카드를 다시 누르면 새 서명 요청(키 errandRef:r1)을 만든다. 사람이 누르기 전에는 만들지 않는다. 파우치 지갑 id를 넘긴다", async () => {
    const create = vi.spyOn(pouchi, "createSignRequest");
    const { errand, card } = await orderDraft();
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ walletId: "wallet-1", appId: "app-1" }));
    pouchi.reject(first.requestId);
    await svc.complete(userId, errand.id, { result: {} });
    expect((await errands.get(userId, errand.id)).status).toBe("failed");
    expect(pouchi.list()).toHaveLength(1); // 자동으로 새 요청을 만들지 않았다
    const second = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    expect(second.requestId).not.toBe(first.requestId);
    const base = pouchi.list()[0]?.idempotencyKey ?? "";
    expect(base).toMatch(new RegExp("^" + errandRefToBytes32(errand.id) + ":[0-9a-f]{8}$"));
    expect(pouchi.list().map((r) => r.idempotencyKey)).toEqual([base, base + ":r1"]);
    // 새 요청이 승인되고 체인에 결제가 있으면 판정이 이 요청을 이 심부름의 것으로 본다
    await remember(errand.id);
    pouchi.approve(second.requestId, chainPaid(errand.id, "order-mock"));
    expect((await svc.complete(userId, errand.id, { result: { resultHandle: pouchi.resultHandleFor(second.requestId) } })).errand.status).toBe("waiting_external");
    // 승인된 요청은 다시 누르면 같은 요청이다
    const fresh = await orderDraft();
    expect(fresh.errand.id).not.toBe(errand.id);
  });

  it("3. 기한이 지난 요청: 서명 확인 작업이 실패로 옮겨(서명 중으로 남지 않는다) 다시 누를 수 있다", async () => {
    const { errand, card } = await orderDraft();
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_SIGN_WATCH, expect.any(String), { errandId: errand.id, attempt: 0 }, new Date(first.expiresAtMs + 1_000));
    clock.now = first.expiresAtMs + 2_000;
    await svc.watchSigning(errand.id, 0);
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "failed", errorCode: "POUCHI_USER_CANCELLED" });
    const again = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    expect(again.requestId).not.toBe(first.requestId);
  });

  // ---------------------------------------------------------------- 4. 서명 뒤 되돌림

  it("4. 서명은 승인됐는데 userOp이 되돌려졌다: 영수증의 이유를 풀어 blocked (돈은 안 나감), 막힘 카드가 대화로 간다", async () => {
    const { errand, card } = await orderDraft();
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    const tx = keccak256(toBytes("reverted-tx"));
    const reason = encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ServiceDisabled", args: [onchainServiceId("order-mock")] });
    f.receipts.set(tx, { status: "success", logs: userOpLogs(WALLET, false, reason) });
    pouchi.approve(s.requestId, tx);
    published.length = 0;
    const done = await svc.complete(userId, errand.id, { result: { txHash: tx } });
    expect(done.errand.status).toBe("blocked");
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "blocked", errorCode: "CHAIN_SERVICE_DISABLED" });
    expect(published.some((e) => e.type === "blocked" && e.code === "CHAIN_SERVICE_DISABLED")).toBe(true);
    expect((await errands.eventsOf(errand.id)).some((e) => e.type === "paid")).toBe(false);
  });

  // ---------------------------------------------------------------- 5. 상태 밖 체인 결제, 그만두기

  it("5. 확인 기다림 심부름에 결제가 닿았다: 상태는 두고 paid를 기록하고 운영 알림", async () => {
    const { errand } = await orderDraft();
    await remember(errand.id);
    chainPaid(errand.id, "order-mock");
    await svc.onChainLog(errand.id, "paid");
    expect((await errands.get(userId, errand.id)).status).toBe("awaiting_confirm");
    expect((await errands.eventsOf(errand.id)).filter((e) => e.type === "paid")).toHaveLength(1);
    expect(alerts.mock.calls.some((c: unknown[]) => String(c[0]).includes("운영 알림"))).toBe(true);
  });

  it("5. 그만둔 심부름에 결제가 닿았다: 기록하고 접수 없이 환불을 요청한다 (목 가게 환불 한 번), 환불 로그는 기록만", async () => {
    const { errand } = await orderDraft();
    await remember(errand.id);
    await svc.decline(userId, errand.id);
    chainPaid(errand.id, "order-mock");
    await svc.onChainLog(errand.id, "paid");
    await svc.onChainLog(errand.id, "paid");
    expect(refunds).toHaveLength(1);
    expect((await errands.get(userId, errand.id)).status).toBe("cancelled");
    // 환불이 체인에 닿으면(환불 로그) 영수증과 기록만 남고 상태는 그대로 (이동표 밖)
    const ref = errandRefToBytes32(errand.id);
    f.payments.set(ref, { ...(f.payments.get(ref) as RouterPayment), status: "refunded" });
    f.logs.push({ name: "ErrandRefunded", args: { errandRef: ref, payer: WALLET, amount: BigInt(errandsStored[errand.id]?.amountAokrw ?? "0") }, txHash: keccak256(toBytes("refund-tx")), logIndex: 0, blockNumber: 50n });
    await svc.onChainLog(errand.id, "refunded");
    expect((await errands.get(userId, errand.id)).status).toBe("cancelled");
    expect((await errands.eventsOf(errand.id)).filter((e) => e.type === "refunded")).toHaveLength(1);
    expect((await errands.getDetail(userId, errand.id)).refundReceipt).toBeDefined();
  });

  it("5. 서명 창이 열린 심부름은 그만둘 수 없다 (거절이나 기한 지남 뒤에는 된다)", async () => {
    const { errand, card } = await orderDraft();
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.reject(first.requestId);
    await svc.complete(userId, errand.id, { result: {} });
    // 실패 상태에서 새 요청을 열었다 -> 대기 중
    const second = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    await expect(svc.decline(userId, errand.id)).rejects.toMatchObject({ code: "VALIDATION" }); // running은 그만둘 수 없다
    pouchi.reject(second.requestId);
    await svc.complete(userId, errand.id, { result: {} });
    expect((await svc.decline(userId, errand.id)).errand.status).toBe("cancelled");
  });

  it("5. 서명이 아직 대기 중인 요청이 남은 채 새 카드로 돌아간 심부름은 그만둘 수 없다", async () => {
    const { errand, card } = await orderDraft();
    sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    await errands.applyEvent(errand.id, { type: "failed", source: "server", code: "POUCHI_USER_CANCELLED" });
    await expect(svc.decline(userId, errand.id)).rejects.toMatchObject({ code: "POUCHI_BUSY" });
  });

  // ---------------------------------------------------------------- 7. 접수 실패 뒤 환불

  it("7. 결제 뒤 접수가 실패하면(실제 주문 연결: 견적 해시가 안 맞음) 접수 없는 결제 환불 길로 환불하고, 환불 로그가 닿으면 cancelled와 환불 영수증(확인 줄 셋)", async () => {
    const { errand, card } = await orderDraft({ quoteHash: keccak256(toBytes("틀린 해시")) });
    await remember(errand.id);
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.approve(s.requestId, chainPaid(errand.id, "order-mock"));
    await svc.complete(userId, errand.id, { result: {} });
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "waiting_external", substep: "cancel_requested" });
    expect(refunds).toHaveLength(1);
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_REFUND_WATCH, expect.any(String), expect.objectContaining({ reason: "place_failed", requested: true }), expect.any(Date));
    // 체인에 환불이 닿았다
    const ref = errandRefToBytes32(errand.id);
    f.payments.set(ref, { ...(f.payments.get(ref) as RouterPayment), status: "refunded" });
    f.logs.push({ name: "ErrandRefunded", args: { errandRef: ref, payer: WALLET, amount: BigInt(errandsStored[errand.id]?.amountAokrw ?? "0") }, txHash: keccak256(toBytes("refund-tx-2")), logIndex: 0, blockNumber: 50n });
    await svc.watchRefund(errand.id, 0, "place_failed");
    expect((await errands.get(userId, errand.id)).status).toBe("cancelled");
    const detail = await errands.getDetail(userId, errand.id);
    expect(detail.refundReceipt?.proofs).toEqual(["보낸 곳: 주문 서비스", "받은 곳: 내 지갑", "결제했던 기록과 같은 심부름"]);
    // 대화에는 문서에 글이 없는 말을 지어 보내지 않는다 (상태 사건만)
    expect(published.filter((e) => e.type === "result")).toHaveLength(0);
  });

  it("7. 환불도 못 하면(목 가게 환불 실패) 운영 알림을 남기고 cancel_requested에 둔다. 환불 확인 작업이 요청을 다시 한다", async () => {
    refundFails = true;
    const { errand, card } = await orderDraft({ quoteHash: keccak256(toBytes("틀린 해시")) });
    await remember(errand.id);
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.approve(s.requestId, chainPaid(errand.id, "order-mock"));
    await svc.complete(userId, errand.id, { result: {} });
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "waiting_external", substep: "cancel_requested" });
    expect(alerts.mock.calls.some((c: unknown[]) => String(c[0]).includes("환불 요청에 실패") || String(c[0]).includes("접수 없는 결제의 환불"))).toBe(true);
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_REFUND_WATCH, expect.any(String), expect.objectContaining({ requested: false }), expect.any(Date));
    refundFails = false;
    await svc.watchRefund(errand.id, 0, "place_failed", false);
    expect(refunds).toHaveLength(1);
  });

  // ---------------------------------------------------------------- 접수 경주

  it("접수 중(placing)에는 취소할 수 없고, 멈춘 접수는 작업이 이어서 접수한다", async () => {
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    const place = vi.spyOn(connectors, "place").mockRejectedValueOnce(new Error("프로세스가 죽었다"));
    pouchi.approve(s.requestId, chainPaid(errand.id, "order-mock"));
    // place가 던지면 환불 길로 가므로, 죽은 프로세스는 claim만 하고 끝난 상태로 만든다
    place.mockRestore();
    await errands.applyEvent(errand.id, { type: "paid", source: "chain", txHash: chainPaid(errand.id, "order-mock", keccak256(toBytes("tx-x"))), logIndex: 7 });
    expect(await errands.claimPlacement(errand.id)).toBe(true);
    const detail = await errands.getDetail(userId, errand.id);
    expect(detail.cancellable).toBe(false);
    // 자리 잡은 시각(updated_at)은 실제 now()라 가짜 시계 기준으로 오래된 시각에 둔다 (실제 날짜가 NOW를 지나도 같은 결과)
    await t.pool.query("update errands set updated_at = $2 where id = $1", [errand.id, new Date(NOW - 3600_000)]);
    await svc.recoverPlacing(errand.id);
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "waiting_external", substep: "accepted" });
    expect(JOB_PLACE_RECOVER).toBe("errand.place_recover");
  });

  // ---------------------------------------------------------------- 9. 같은 토큰 다시 누름

  it("9. 막힘 뒤 같은 토큰을 다시 누르면 첫 결과(같은 막힘 카드)를 준다. 이미 풀렸으면 새 확인 카드. 막힘 카드는 대화 기록으로 간다", async () => {
    f.simulate = { ok: false, error: { source: "router", name: "WalletPaused", args: [], code: "CHAIN_PAUSED", named: {} } };
    const { errand, card } = await orderDraft();
    const first = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    expect(first).toMatchObject({ next: "blocked", code: "CHAIN_PAUSED" });
    expect(published.filter((e) => e.type === "blocked")).toHaveLength(1);
    const again = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    expect(again).toMatchObject({ next: "blocked", code: "CHAIN_PAUSED" });
    f.simulate = { ok: true };
    const resolved = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    expect(resolved.next).toBe("new_card");
    expect((await errands.get(userId, errand.id)).status).toBe("awaiting_confirm");
  });

  it("쓴 토큰은 검사를 건너뛰지 않는다: 실패한 카드를 같은 토큰으로 다시 눌렀을 때 그 사이 막혔으면 서명 지시가 아니라 막힘", async () => {
    const { errand, card } = await orderDraft();
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.reject(first.requestId);
    await svc.complete(userId, errand.id, { result: {} });
    f.simulate = { ok: false, error: { source: "router", name: "WalletPaused", args: [], code: "CHAIN_PAUSED", named: {} } };
    const again = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    expect(again).toMatchObject({ next: "blocked", code: "CHAIN_PAUSED" });
    expect((await errands.get(userId, errand.id)).status).toBe("blocked");
    expect(pouchi.list()).toHaveLength(1);
  });

  // ---------------------------------------------------------------- 오류 대응

  it("연결 실패(SERVICE_UNAVAILABLE)는 failed (사람이 다시 누른다), 연결의 가격 바뀜 오류는 새 카드", async () => {
    const { errand, card } = await orderDraft();
    const quote = vi.spyOn(connectors, "quote").mockRejectedValueOnce(new AppError("SERVICE_UNAVAILABLE", "연결이 안 된다"));
    await expect(svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "failed", errorCode: "SERVICE_UNAVAILABLE" });
    quote.mockRejectedValueOnce(new AppError("QUOTE_CHANGED", "가격이 바뀌었다"));
    expect((await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).next).toBe("new_card");
    quote.mockRestore();
  });

  it("dry run이 ErrandExists(이미 결제됨)면 막힘이 아니라 판정으로 넘어간다", async () => {
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    chainPaid(errand.id, "order-mock");
    f.simulate = { ok: false, error: { source: "router", name: "ErrandExists", args: [], code: "CHAIN_DUPLICATE_ERRAND", named: {} } };
    expect(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).toEqual({ next: "done" });
    expect((await errands.get(userId, errand.id)).status).toBe("waiting_external");
  });

  // ---------------------------------------------------------------- 사건

  it("서버 멈춤이면 resume과 사건으로 새 카드를 만들지 않는다. 지갑 채움은 막힌 금액을 합쳐서 본다", async () => {
    f.balance = 1n;
    const u = await insertUser(t.db);
    const params = { kind: "order", qty: 2, optionIds: [] };
    const q = await connectors.quote(u, "order-mock", "gimbap", params as never);
    const make = async () => {
      const d = await svc.draft({ userId: u, kind: "order", serviceId: "order-mock", quote: storedOf(q, { quoteParams: params }) });
      await svc.confirm(u, d.errand.id, { consentToken: tokenOf(d.card) });
      return d.errand.id;
    };
    const a = await make();
    const b = await make();
    published.length = 0;
    // 잔액이 하나 값(7,000원)만큼만: 둘 다 낼 수 있어 보여도 합은 못 낸다
    await svc.onWalletFunded({ userId: u, balance: 10_000n * WON });
    expect(published.filter((e) => e.type === "confirm_card")).toHaveLength(1);
    expect((await errands.get(u, a)).status).toBe("awaiting_confirm");
    expect((await errands.get(u, b)).status).toBe("blocked");
    paused = true;
    await expect(svc.resume(u, b)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    published.length = 0;
    await svc.onWalletFunded({ userId: u, balance: 100_000n * WON });
    expect(published).toEqual([]);
  });

  it("권한이 바뀌었다는 사건이 두 번 와도 카드는 한 번 (살아 있는 토큰이 있으면 건너뛴다), 체인 멈춤이 풀리면 멈춤으로 막힌 심부름에 새 카드", async () => {
    f.simulate = { ok: false, error: { source: "router", name: "WalletPaused", args: [], code: "CHAIN_PAUSED", named: {} } };
    const u = await insertUser(t.db);
    const q = await connectors.quote(u, "order-mock", "gimbap", { kind: "order", qty: 2, optionIds: [] } as never);
    const d = await svc.draft({ userId: u, kind: "order", serviceId: "order-mock", quote: storedOf(q, { quoteParams: { kind: "order", qty: 2, optionIds: [] } }) });
    await svc.confirm(u, d.errand.id, { consentToken: tokenOf(d.card) });
    expect((await errands.get(u, d.errand.id)).status).toBe("blocked");
    published.length = 0;
    await svc.onPermsChanged({ userId: u, paused: false });
    await svc.onPermsChanged({ userId: u, serviceId: "order-mock" });
    expect(published.filter((e) => e.type === "confirm_card")).toHaveLength(1);
  });

  // ---------------------------------------------------------------- 예약, 열차: 견적이 묶은 offerRef와 검색의 offerRef는 다르다

  it("예약: 견적 해시에는 견적의 offerRef(r:...), 다시 견적에는 검색의 offerRef. 접수까지 실제 연결로 가고, 진행 카드는 가게 이름 부제와 한도 확인 줄을 보인다", async () => {
    const found = await connectors.search(userId, { kind: "reservation", constraints: { date: "2026-12-06" } });
    const cand = found.find((c) => c.confirmBy !== "call" && (c.priceAokrw ?? 0n) > 0n);
    if (cand === undefined) throw new Error("예약 후보가 없다");
    const offer = await connectors.getOffer(userId, "reservation-mock", cand.offerRef);
    const startAtMs = offer.options?.find((o) => o.available && o.startAtMs !== undefined)?.startAtMs;
    if (startAtMs === undefined) throw new Error("예약 시각이 없다");
    const params = { kind: "reservation", startAtMs, partySize: 4 };
    const q = await connectors.quote(userId, "reservation-mock", cand.offerRef, params as never);
    expect(q.offerRef).not.toBe(cand.offerRef);
    f.status = { ...f.status, perTxCap: 50_000n * WON };
    const d = await svc.draft({
      userId,
      kind: "reservation",
      serviceId: "reservation-mock",
      quote: storedOf(q, { title: cand.title.text + " 보증금", serviceName: "예약 서비스", payeeLabel: cand.title.text + " (예약 서비스)", quoteParams: params, searchOfferRef: cand.offerRef }),
    });
    await remember(d.errand.id);
    clock.now = NOW + 3 * 60_000; // 견적을 다시 부르면 만료 시각이 달라진다 (같은 금액이면 카드의 견적을 그대로 쓴다)
    const s = sign(await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) }));
    const paying = published.find((e) => e.type === "live_card" && e.live.state === "paying");
    expect(paying).toMatchObject({ live: { sub: expect.stringContaining(cand.title.text) } });
    if (paying?.type !== "live_card") throw new Error();
    expect(paying.live.sub).not.toContain("예약 서비스");
    expect(paying.live.checks?.map((c) => c.text)).toEqual(["내 지갑: 예약 서비스에 준 권한 안이에요", "마루 체인: 한 번에 쓸 돈 5만 원 안이에요", "가게: 자리 확인하는 중"]);
    pouchi.approve(s.requestId, chainPaid(d.errand.id, "reservation-mock"));
    const done = await svc.complete(userId, d.errand.id, { result: {} });
    expect(done.errand.status).toBe("waiting_external"); // 접수(place)가 PRICE_CHANGED로 실패하지 않았다
    expect((await errands.get(userId, d.errand.id)).substep).not.toBe("cancel_requested");
    const row = await t.pool.query("select 1 from mock_orders where errand_ref = $1 and service_id = 'reservation-mock'", [d.errand.id]);
    expect(row.rowCount).toBe(1);
  });

  it("열차: 접수까지 실제 연결 (견적의 offerRef m:..., 검색의 offerRef t:...)", async () => {
    const [train] = await connectors.search(userId, { kind: "train", constraints: { depStation: "서울", arrStation: "부산", date: "2026-12-06", time: "08:00" } });
    if (train === undefined) throw new Error("열차 후보가 없다");
    const params = { kind: "train", seatClass: "일반실", seatCount: 1, together: false };
    const q = await connectors.quote(userId, "transport-mock", train.offerRef, params as never);
    expect(q.offerRef).not.toBe(train.offerRef);
    const d = await svc.draft({
      userId,
      kind: "train",
      serviceId: "transport-mock",
      quote: storedOf(q, { title: "서울에서 부산", serviceName: "교통 서비스", quoteParams: params, searchOfferRef: train.offerRef }),
    });
    await remember(d.errand.id);
    clock.now = NOW + 2 * 60_000;
    const s = sign(await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) }));
    pouchi.approve(s.requestId, chainPaid(d.errand.id, "transport-mock"));
    const done = await svc.complete(userId, d.errand.id, { result: {} });
    expect(done.errand.status).toBe("waiting_external");
    expect((await errands.get(userId, d.errand.id)).substep).not.toBe("cancel_requested");
  });

  // ---------------------------------------------------------------- 재검토 반영

  it("재검토 1: 확인 기다림 중에 결제가 닿아 기록만 한 뒤 누르면(ErrandExists) 이동이 적용되고 접수가 따른다 (서명 중에 영영 남지 않는다)", async () => {
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    chainPaid(errand.id, "order-mock");
    await svc.onChainLog(errand.id, "paid");
    expect((await errands.get(userId, errand.id)).status).toBe("awaiting_confirm");
    // 돈이 이미 나갔으니 그만둘 수 없다
    await expect(svc.decline(userId, errand.id)).rejects.toMatchObject({ code: "VALIDATION" });
    f.simulate = { ok: false, error: { source: "router", name: "ErrandExists", args: [], code: "CHAIN_DUPLICATE_ERRAND", named: {} } };
    expect(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).toEqual({ next: "done" });
    expect(await errands.get(userId, errand.id)).toMatchObject({ status: "waiting_external", substep: "accepted" });
    const paidEvents = (await errands.eventsOf(errand.id)).filter((e) => e.type === "paid");
    expect(paidEvents).toHaveLength(1);
    expect(paidEvents[0]?.toStatus).toBe("waiting_external");
    const row = await t.pool.query("select 1 from mock_orders where errand_ref = $1", [errand.id]);
    expect(row.rowCount).toBe(1);
  });

  it("재검토 1: 막힘 상태에서 결제가 닿아 기록만 한 경우도 같다 (resume 뒤 누르면 접수)", async () => {
    f.simulate = { ok: false, error: { source: "router", name: "WalletPaused", args: [], code: "CHAIN_PAUSED", named: {} } };
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    chainPaid(errand.id, "order-mock");
    await svc.onChainLog(errand.id, "paid");
    expect((await errands.get(userId, errand.id)).status).toBe("blocked");
    const next = await svc.resume(userId, errand.id);
    f.simulate = { ok: false, error: { source: "router", name: "ErrandExists", args: [], code: "CHAIN_DUPLICATE_ERRAND", named: {} } };
    expect(await svc.confirm(userId, errand.id, { consentToken: tokenOf(next.card) })).toEqual({ next: "done" });
    expect((await errands.get(userId, errand.id)).status).toBe("waiting_external");
  });

  it("재검토 2: 승인됐는데 userOp이 되돌려졌으면 죽은 요청이다: 그만둘 수 있고, 새 카드를 누르면 새 서명 요청이 열린다", async () => {
    const { errand, card } = await orderDraft();
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    const tx = keccak256(toBytes("reverted-tx-2"));
    f.receipts.set(tx, { status: "success", logs: userOpLogs(WALLET, false, encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ServiceDisabled", args: [onchainServiceId("order-mock")] })) });
    pouchi.approve(first.requestId, tx);
    await svc.complete(userId, errand.id, { result: { txHash: tx } });
    expect((await errands.get(userId, errand.id)).status).toBe("blocked");
    const next = await svc.resume(userId, errand.id);
    const second = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(next.card) }));
    expect(second.requestId).not.toBe(first.requestId);
    expect(pouchi.list()).toHaveLength(2);
  });

  it("재검토 2: 되돌려진 요청이 남은 막힘 심부름은 그만둘 수 있다", async () => {
    const { errand, card } = await orderDraft();
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    const tx = keccak256(toBytes("reverted-tx-3"));
    f.receipts.set(tx, { status: "success", logs: userOpLogs(WALLET, false) });
    pouchi.approve(first.requestId, tx);
    await svc.complete(userId, errand.id, { result: {} });
    expect((await errands.get(userId, errand.id)).status).toBe("blocked");
    expect((await svc.decline(userId, errand.id)).errand.status).toBe("cancelled");
  });

  it("작업: 접수나 환불 요청으로 이어질 수 있는 errand 작업은 자동 재시도하지 않는다 (retryLimit 0)", () => {
    svc.onModuleInit();
    const names = jobs.register.mock.calls.map((c: unknown[]) => [c[0], (c[2] as { retryLimit?: number } | undefined)?.retryLimit]);
    expect(names).toEqual(
      expect.arrayContaining([
        ["errand.chain_log", 0],
        ["errand.status_poll", 0],
        ["errand.refund_watch", 0],
        ["errand.sign_watch", 0],
        ["errand.place_recover", 0],
      ]),
    );
  });

  it("그만둔 심부름에 결제가 닿으면 환불 확인 작업을 건다. 환불 요청이 실패했으면 확인 때 다시 요청하고, 이미 환불됐으면 다시 요청하지 않는다", async () => {
    refundFails = true;
    const { errand } = await orderDraft();
    await remember(errand.id);
    await svc.decline(userId, errand.id);
    chainPaid(errand.id, "order-mock");
    await svc.onChainLog(errand.id, "paid");
    expect(refunds).toHaveLength(0);
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_REFUND_WATCH, expect.any(String), expect.objectContaining({ reason: "orphan", requested: false }), expect.any(Date));
    refundFails = false;
    await svc.watchRefund(errand.id, 0, "orphan", false);
    expect(refunds).toHaveLength(1);
    // 체인이 이미 환불됨이면 다시 요청하지 않는다 (거짓 알림 없음)
    const ref = errandRefToBytes32(errand.id);
    f.payments.set(ref, { ...(f.payments.get(ref) as RouterPayment), status: "refunded" });
    alerts.mockClear();
    await svc.watchRefund(errand.id, 1, "orphan", false);
    expect(refunds).toHaveLength(1);
    expect(alerts.mock.calls.some((c: unknown[]) => String(c[0]).includes("환불 요청에 실패"))).toBe(false);
  });

  it("진행 사건은 취소 요청 단계를 덮어쓰지 않는다", async () => {
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.approve(s.requestId, chainPaid(errand.id, "order-mock"));
    await svc.complete(userId, errand.id, { result: {} });
    await errands.applyEvent(errand.id, { type: "cancel_requested", source: "server", payload: { refundable: true, reason: "user" } });
    await errands.applyEvent(errand.id, { type: "progressed", source: "server", substep: "cooking" });
    expect((await errands.get(userId, errand.id)).substep).toBe("cancel_requested");
  });

  it("멈춘 접수 이어받기는 처음 접수가 진행 중인 동안에는 하지 않는다 (잡은 지 충분히 지나야 한다)", async () => {
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    const tx = chainPaid(errand.id, "order-mock");
    pouchi.approve(s.requestId, tx);
    await errands.applyEvent(errand.id, { type: "paid", source: "chain", txHash: tx, logIndex: 1 });
    expect(await errands.claimPlacement(errand.id)).toBe(true);
    clock.now = Date.now(); // 방금 잡았다 (행의 갱신 시각은 실제 시계)
    await svc.recoverPlacing(errand.id);
    expect((await errands.get(userId, errand.id)).substep).toBe("placing");
    clock.now = Date.now() + 120_000;
    await svc.recoverPlacing(errand.id);
    expect((await errands.get(userId, errand.id)).substep).toBe("accepted");
  });

  it("앞선 요청이 뒤늦게 승인돼 결제가 나가도 (현재 요청이 아니어도) 키가 이 심부름 것이면 판정한다", async () => {
    const { errand, card } = await orderDraft();
    await remember(errand.id);
    const first = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.reject(first.requestId);
    await svc.complete(userId, errand.id, { result: {} });
    const second = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    expect(second.requestId).not.toBe(first.requestId);
    // 첫 요청이 뒤늦게 승인됐고 그 거래로 결제가 나갔다
    pouchi.approve(first.requestId, chainPaid(errand.id, "order-mock"));
    const done = await svc.complete(userId, errand.id, { result: {} });
    expect(done.errand.status).toBe("waiting_external");
  });

  it("실패한 심부름은 옛 토큰이 지워진 뒤에도 resume으로 새 카드를 받는다", async () => {
    const { errand, card } = await orderDraft();
    const s = sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }));
    pouchi.reject(s.requestId);
    await svc.complete(userId, errand.id, { result: {} });
    await t.pool.query("delete from consents where errand_id = $1", [errand.id]);
    await expect(svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    const next = await svc.resume(userId, errand.id);
    expect(next.card.consentToken).toBeDefined();
    expect((await errands.get(userId, errand.id)).status).toBe("awaiting_confirm");
    expect(sign(await svc.confirm(userId, errand.id, { consentToken: tokenOf(next.card) })).requestId).not.toBe(s.requestId);
  });

  it("쓴 토큰을 다시 눌렀는데 그 사이 새 카드가 나갔으면 첫 결과(그 카드)를 그대로 준다, 새 카드를 또 내지 않는다", async () => {
    f.status = { ...f.status, enabled: false, periodLimit: 0n };
    f.simulate = { ok: false, error: decodeChainError(encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ServiceDisabled", args: [onchainServiceId("order-mock")] })) };
    const u = await insertUser(t.db);
    const q = await connectors.quote(u, "order-mock", "gimbap", { kind: "order", qty: 2, optionIds: [] } as never);
    const d = await svc.draft({ userId: u, kind: "order", serviceId: "order-mock", quote: storedOf(q, { quoteParams: { kind: "order", qty: 2, optionIds: [] } }) });
    expect((await svc.confirm(u, d.errand.id, { consentToken: tokenOf(d.card) })).next).toBe("grant");
    await svc.onPermsChanged({ userId: u, serviceId: "order-mock" });
    const issued = published.filter((e) => e.type === "confirm_card");
    const again = await svc.confirm(u, d.errand.id, { consentToken: tokenOf(d.card) });
    if (again.next !== "new_card") throw new Error("새 카드가 아니다: " + again.next);
    const last = issued.at(-1);
    if (last?.type !== "confirm_card") throw new Error();
    expect(again.card.consentToken).toBe(last.card.consentToken);
    expect(published.filter((e) => e.type === "confirm_card")).toHaveLength(issued.length);
  });

  it("전화 심부름(call_shop, call_refund)의 확인은 calls.confirmAndStart의 결과를 그대로 돌려준다 (결제 길과 상태 사건을 건드리지 않는다)", async () => {
    const confirmAndStart = vi.fn(async (): Promise<unknown> => ({ next: "call_started", callRef: "call-1" }));
    const forCalls = new ErrandActionsService(errands, cards, consent, new PaymentService(f.chain, pouchi), { confirmAndStart } as never, connectors, users as never, {} as never, jobs as unknown as JobsService, {} as never, events, clock);
    for (const kind of ["call_shop", "call_refund"] as const) {
      const made = await errands.create({ userId, kind });
      const res = await forCalls.confirm(userId, made.id, { consentToken: "토큰" });
      expect(res).toEqual({ next: "call_started", callRef: "call-1" });
      expect(confirmAndStart).toHaveBeenLastCalledWith(userId, made.id, { consentToken: "토큰" });
      // 상태는 calls가 정한다: 여기서 consent_used를 적용하지 않았다
      expect((await errands.get(userId, made.id)).status).toBe("draft");
    }
    // 시간대 밖(새 카드), 막힘 응답도 그대로
    confirmAndStart.mockResolvedValueOnce({ next: "call_scheduled", atMs: NOW + 1000 });
    const again = await errands.create({ userId, kind: "call_shop" });
    expect(await forCalls.confirm(userId, again.id, { consentToken: "t" })).toEqual({ next: "call_scheduled", atMs: NOW + 1000 });
    // 결제 심부름은 calls를 부르지 않는다
    confirmAndStart.mockClear();
    const { errand, card } = await orderDraft();
    await forCalls.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    expect(confirmAndStart).not.toHaveBeenCalled();
  });

  it("answer: needs_info 심부름의 물음에 답하면(pick의 optionId, 글) planning으로 돌아가고 errand.answered 사건이 간다. 다른 상태, 전화, 남의 심부름은 거절", async () => {
    const got: unknown[] = [];
    events.on("errand.answered", (e: unknown) => got.push(e));
    const made = await errands.create({ userId, kind: "reservation" });
    await errands.applyEvent(made.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(made.id, { type: "info_asked", source: "server" });
    // 카드에 없는 후보는 받지 않는다 (후보 카드의 고르기는 errand-actions.answer.spec)
    await expect(svc.answer(userId, made.id, { optionId: "gangnam-hwaro" })).rejects.toMatchObject({ code: "VALIDATION" });
    const res = await svc.answer(userId, made.id, { text: "강남 화로" });
    expect(res.errand.status).toBe("planning");
    expect(got).toEqual([{ userId, errandId: made.id, answer: { text: "강남 화로" } }]);
    await expect(svc.answer(userId, made.id, { text: "또" })).rejects.toMatchObject({ code: "VALIDATION" });
    const call = await errands.create({ userId, kind: "call_shop" });
    await expect(svc.answer(userId, call.id, { text: "응" })).rejects.toMatchObject({ code: "VALIDATION" });
    const other = await insertUser(t.db);
    const second = await errands.create({ userId, kind: "order" });
    await errands.applyEvent(second.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(second.id, { type: "info_asked", source: "server" });
    await expect(svc.answer(other, second.id, { text: "응" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await svc.answer(userId, second.id, { text: "응" })).errand.status).toBe("planning");
  });

  it("미뤄 건 전화(waiting_external, call_scheduled)를 그만두면 calls.cancelScheduled로 거절한다. 다른 전화 상태는 기존대로", async () => {
    const cancelScheduled = vi.fn(async (): Promise<void> => undefined);
    const forCalls = new ErrandActionsService(errands, cards, consent, new PaymentService(f.chain, pouchi), { cancelScheduled } as never, connectors, users as never, {} as never, jobs as unknown as JobsService, {} as never, events, clock);
    const made = await errands.create({ userId, kind: "call_shop" });
    await errands.applyEvent(made.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(made.id, { type: "card_issued", source: "server" });
    await errands.applyEvent(made.id, { type: "call_scheduled", source: "user" });
    expect((await errands.get(userId, made.id)).substep).toBe("call_scheduled");
    await forCalls.decline(userId, made.id);
    expect(cancelScheduled).toHaveBeenCalledWith(userId, made.id);
    // 걸리는 중인 전화는 그만둘 수 없다 (이 길이 아니다)
    cancelScheduled.mockClear();
    const running = await errands.create({ userId, kind: "call_shop" });
    await errands.applyEvent(running.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(running.id, { type: "card_issued", source: "server" });
    await errands.applyEvent(running.id, { type: "consent_used", source: "user" });
    await expect(forCalls.decline(userId, running.id)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(cancelScheduled).not.toHaveBeenCalled();
  });
});
