import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { ConfirmCardSchema, errandRefToBytes32, onchainServiceId } from "@yongi/shared";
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
import { ErrandActionsService, JOB_HOLD_EXPIRE, JOB_REFUND_WATCH } from "./errand-actions.service";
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

describe("예약 끝까지 (실제 예약 연결과 목 모듈, 가짜 체인, 목 파우치)", () => {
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
    serviceName: "예약 서비스",
    amountAokrw: q.amountAokrw.toString(),
    quoteHash: q.quoteHash,
    expiresAtMs: q.expiresAtMs,
    offerRef: q.offerRef,
    lines: q.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
    ...over,
  });

  /** 검색, 자세히, 견적까지 실제 연결로 한 뒤 초안 (agent의 draft_errand와 같은 값을 적는다). */
  async function reserve(date: string, placeText = "강남 화로", party = 4) {
    const found = await connectors.search(userId, { kind: "reservation", query: placeText, constraints: { date } });
    const cand = found[0];
    if (cand === undefined) throw new Error("후보가 없다: " + placeText);
    const offer = await connectors.getOffer(userId, "reservation-mock", cand.offerRef);
    const startAtMs = offer.options?.find((o) => o.startAtMs !== undefined)?.startAtMs;
    if (startAtMs === undefined) throw new Error("시각이 없다");
    const params = { kind: "reservation", startAtMs, partySize: party };
    const q = await connectors.quote(userId, "reservation-mock", cand.offerRef, params as never);
    const quote = storedOf(q, { title: cand.title.text + " 보증금", payeeLabel: cand.title.text + " (예약 서비스)", quoteParams: params, searchOfferRef: cand.offerRef });
    return { cand, startAtMs, quote, q };
  }

  async function draftOf(date: string, over: Partial<StoredQuote> = {}) {
    const r = await reserve(date);
    const d = await svc.draft({ userId, kind: "reservation", serviceId: "reservation-mock", quote: { ...r.quote, ...over } });
    return { ...r, ...d };
  }

  function chainPaid(errandId: string): Hex {
    const stored = errandsStored[errandId];
    if (stored === undefined) throw new Error("저장된 견적을 모른다");
    const ref = errandRefToBytes32(errandId);
    const hash = keccak256(toBytes("tx-" + errandId));
    f.payments.set(ref, { payer: WALLET, serviceId: onchainServiceId("reservation-mock"), payee: SHOP, amount: BigInt(stored.amountAokrw), paidAtMs: clock.now, status: "paid", quoteHash: stored.quoteHash as Hex });
    f.logs.push({ name: "ErrandPaid", args: { errandRef: ref, payer: WALLET, serviceId: onchainServiceId("reservation-mock"), payee: SHOP, amount: BigInt(stored.amountAokrw), quoteHash: stored.quoteHash }, txHash: hash, logIndex: 1, blockNumber: 42n });
    return hash;
  }
  const errandsStored: Record<string, StoredQuote> = {};
  const remember = async (id: string): Promise<void> => void (errandsStored[id] = (await errands.find(id))?.quote as StoredQuote);
  const tokenOf = (c: { consentToken?: string }): string => c.consentToken ?? "";
  const sign = (r: Awaited<ReturnType<ErrandActionsService["confirm"]>>) => {
    if (r.next !== "sign" || r.step.sign.mode !== "request") throw new Error("서명 지시가 아니다: " + r.next);
    return r.step.sign;
  };
  const refundedOnChain = (id: string): void => {
    const ref = errandRefToBytes32(id);
    f.payments.set(ref, { ...(f.payments.get(ref) as RouterPayment), status: "refunded" });
    f.logs.push({ name: "ErrandRefunded", args: { errandRef: ref, payer: WALLET, amount: BigInt(errandsStored[id]?.amountAokrw ?? "0") }, txHash: keccak256(toBytes("refund-" + id)), logIndex: 0, blockNumber: 50n });
  };
  const mocksOf = (): MocksService => new MocksService(f.chain, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig(), {} as never, events);
  const FUTURE = "2026-12-08";

  async function paidAndPlaced(date: string) {
    const d = await draftOf(date);
    await remember(d.errand.id);
    const s = sign(await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) }));
    pouchi.approve(s.requestId, chainPaid(d.errand.id));
    const done = await svc.complete(userId, d.errand.id, { result: {} });
    expect(done.errand.status).toBe("waiting_external");
    return d;
  }

  // ---------------------------------------------------------------- 흐름

  it("초안: 카드 전에 자리를 잡고(10분 보류, hold.expire 작업), 카드는 Main 보드 글이다", async () => {
    const d = await draftOf(FUTURE);
    expect(d.errand.status).toBe("awaiting_confirm");
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_HOLD_EXPIRE, expect.any(String), { errandId: d.errand.id, expiresAtMs: NOW + 10 * 60_000 }, new Date(NOW + 10 * 60_000));
    expect(await connectors.status(userId, "reservation-mock", d.errand.id)).toMatchObject({ substep: "held" });
    ConfirmCardSchema.parse(d.card);
    expect(d.card.say).toBe("강남 화로에 자리 있어용. 보증금 들고 다녀올까용?");
    expect(d.card.lines).toEqual([
      { label: "12월 8일 화요일 저녁 7시, 4명", value: "" },
      { label: "보증금", value: "20,000원", tone: "strong" },
    ]);
  });

  it("끝까지: 확인, 서명, 판정, 접수, 가게 확정, 방문 전, 방문일이 지나면 done, 영수증과 다녀왔어용", async () => {
    f.status = { ...f.status, perTxCap: 50_000n * WON };
    const d = await paidAndPlaced(FUTURE);
    // 접수: 가게 확정을 기다린다 (진행 카드는 가게 이름과 세 줄)
    const waiting = published.filter((e) => e.type === "live_card").at(-1);
    if (waiting?.type !== "live_card") throw new Error();
    expect(waiting.live.sub).toBe("강남 화로, 20,000원");
    expect(waiting.live.checks?.map((c) => c.text)).toEqual(["내 지갑: 예약 서비스에 준 권한 안이에요", "마루 체인: 한 번에 쓸 돈 5만 원 안이에요", "가게: 자리 확인하는 중"]);
    expect(await errands.get(userId, d.errand.id)).toMatchObject({ substep: "held" });
    clock.now = NOW + 40_000;
    await svc.pollStatus(d.errand.id);
    expect((await errands.get(userId, d.errand.id)).substep).toBe("confirmed_by_shop");
    clock.now = NOW + 70_000;
    await svc.pollStatus(d.errand.id);
    expect((await errands.get(userId, d.errand.id)).substep).toBe("upcoming");
    clock.now = d.startAtMs + 1000;
    await svc.pollStatus(d.errand.id);
    expect((await errands.get(userId, d.errand.id)).status).toBe("done");
    const detail = await errands.getDetail(userId, d.errand.id);
    expect(detail.receipt).toMatchObject({ kind: "pay", amount: "20,000원" });
    expect(published.some((e) => e.type === "result" && e.text === "다녀왔어용." && e.receipt)).toBe(true);
  });

  it("보류가 끝나면 놓고(hold.expire), 만료된 카드를 누르면 다시 잡아 새 카드: '자리를 다시 확인할게용'. 더 늦게 다시 잡은 보류는 놓지 않는다", async () => {
    const d = await draftOf(FUTURE);
    clock.now = NOW + 11 * 60_000;
    await svc.expireHold(d.errand.id, NOW + 10 * 60_000);
    expect(await connectors.status(userId, "reservation-mock", d.errand.id)).toEqual({}); // 놓였다
    published.length = 0;
    const fresh = await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) });
    if (fresh.next !== "new_card") throw new Error("새 카드가 아니다: " + fresh.next);
    expect(await connectors.status(userId, "reservation-mock", d.errand.id)).toMatchObject({ substep: "held" });
    expect(published.map((e) => e.type)).toEqual(["say", "confirm_card"]);
    expect(published[0]).toMatchObject({ text: "자리를 다시 확인할게용" });
    // 옛 만료 시각의 작업이 늦게 돌아도 새 보류는 그대로
    await svc.expireHold(d.errand.id, NOW + 10 * 60_000);
    expect(await connectors.status(userId, "reservation-mock", d.errand.id)).toMatchObject({ substep: "held" });
    sign(await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(fresh.card) }));
    // 결제 중에는 보류를 놓지 않는다
    clock.now += 11 * 60_000;
    await svc.expireHold(d.errand.id, clock.now - 1);
    expect(await connectors.status(userId, "reservation-mock", d.errand.id)).toMatchObject({ substep: "held" });
  });

  it("보류를 다시 잡을 때 자리가 없으면 카드 대신 막힘 (매진)", async () => {
    const d = await draftOf(FUTURE);
    clock.now = NOW + 11 * 60_000;
    await svc.expireHold(d.errand.id, NOW + 10 * 60_000);
    await mocksOf().setSwitches("reservation-mock", { soldOutRate: 1 });
    try {
      const res = await svc.confirm(userId, d.errand.id, { consentToken: tokenOf(d.card) });
      expect(res).toMatchObject({ next: "blocked", code: "OFFER_SOLD_OUT" });
    } finally {
      await mocksOf().setSwitches("reservation-mock", { soldOutRate: 0 });
    }
  });

  it("취소(환불 기한 전): 취소 카드는 돌려받는 돈을 보이고, 취소하면 연결이 환불하고 환불 로그가 닿으면 cancelled와 환불 영수증", async () => {
    const d = await paidAndPlaced(FUTURE);
    const prep = await svc.cancelPrepare(userId, d.errand.id);
    expect(prep.card.lines).toEqual(expect.arrayContaining([{ label: "돌려받는 돈", value: "20,000원", tone: "strong" }]));
    const res = await svc.cancel(userId, d.errand.id, { consentToken: tokenOf(prep.card) });
    expect(res.errand.status).toBe("waiting_external");
    expect(refunds).toHaveLength(1);
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_REFUND_WATCH, expect.any(String), expect.objectContaining({ reason: "user", requested: true }), expect.any(Date));
    refundedOnChain(d.errand.id);
    await svc.watchRefund(d.errand.id, 0, "user");
    expect((await errands.get(userId, d.errand.id)).status).toBe("cancelled");
    const detail = await errands.getDetail(userId, d.errand.id);
    expect(detail.refundReceipt).toMatchObject({ kind: "refund", amount: "+20,000원" });
    expect(detail.refundReceipt?.proofs).toHaveLength(3);
  });

  it("환불 기한이 지난 취소: 시트가 '못 돌려받아용'을 먼저 알리고, 그래도 취소하면 환불 없이 바로 cancelled", async () => {
    const d = await paidAndPlaced("2026-12-05"); // 오늘 저녁 7시: 24시간 전 기한은 이미 지났다
    const prep = await svc.cancelPrepare(userId, d.errand.id);
    expect(prep.card).toMatchObject({ say: "기한이 지나서 보증금은 못 돌려받아용", primary: { label: "그래도 취소" }, secondary: { label: "그만" }, lines: [] });
    const res = await svc.cancel(userId, d.errand.id, { consentToken: tokenOf(prep.card) });
    expect(res.errand.status).toBe("cancelled");
    expect(refunds).toHaveLength(0);
    expect((await errands.getDetail(userId, d.errand.id)).refundReceipt).toBeUndefined();
  });

  it("가게가 거절하면(스위치) 기한과 상관없이 환불: 말, 환불 요청, 환불 로그가 닿으면 cancelled", async () => {
    await mocksOf().setSwitches("reservation-mock", { rejectRate: 1 });
    try {
      const d = await paidAndPlaced(FUTURE);
      published.length = 0;
      clock.now = NOW + 40_000; // 확정 지연이 지나 거절이 보인다
      await svc.pollStatus(d.errand.id);
      expect(await errands.get(userId, d.errand.id)).toMatchObject({ status: "waiting_external", substep: "cancel_requested" });
      expect(published).toContainEqual(expect.objectContaining({ type: "say", text: "가게가 못 받는대용. 보증금은 돌려받는 중이에용" }));
      expect(refunds).toHaveLength(1);
      refundedOnChain(d.errand.id);
      await svc.watchRefund(d.errand.id, 0, "shop_rejected");
      expect((await errands.get(userId, d.errand.id)).status).toBe("cancelled");
      expect((await errands.getDetail(userId, d.errand.id)).refundReceipt).toBeDefined();
    } finally {
      await mocksOf().setSwitches("reservation-mock", { rejectRate: 0 });
    }
  });

  it("보증금 0원은 거절한다 (Q-69): 연결은 견적을 주지 않고, 0원 초안도 만들지 않는다", async () => {
    await expect(connectors.quote(userId, "reservation-mock", "nonhyeon-gogi@2026-12-08", { kind: "reservation", startAtMs: Date.UTC(2026, 11, 8, 10, 30), partySize: 4 } as never)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    const r = await reserve(FUTURE);
    await expect(svc.draft({ userId, kind: "reservation", serviceId: "reservation-mock", quote: { ...r.quote, amountAokrw: "0" } })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("전화로 확인하는 가게는 보류도 카드도 만들지 않는다 (전화 심부름으로 가야 한다): 심부름은 실패로 남는다", async () => {
    const found = await connectors.search(userId, { kind: "reservation", query: "전화 확인", constraints: { date: FUTURE } });
    const cand = found[0];
    if (cand === undefined) throw new Error("전화 확인 가게가 없다");
    expect(cand.confirmBy).toBe("call");
    const offer = await connectors.getOffer(userId, "reservation-mock", cand.offerRef);
    const startAtMs = offer.options?.find((o) => o.startAtMs !== undefined)?.startAtMs ?? 0;
    const params = { kind: "reservation", startAtMs, partySize: 2 };
    const q = await connectors.quote(userId, "reservation-mock", cand.offerRef, params as never);
    await expect(svc.draft({ userId, kind: "reservation", serviceId: "reservation-mock", quote: storedOf(q, { quoteParams: params, searchOfferRef: cand.offerRef }) })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(published.some((e) => e.type === "confirm_card")).toBe(false);
  });

  it("후보 목록 카드와 자리 없음 대안 카드는 보드 글 그대로다", async () => {
    const options = cards.reserveOptions({
      errandId: "e1",
      areaText: "강남역 근처",
      candidates: [
        { id: "a", shopName: "강남 화로", whenText: "금요일 7시", seatText: "4명 자리 있음", depositAokrw: 20_000n * WON },
        { id: "b", shopName: "역삼 숯불집", whenText: "금요일 7시", seatText: "4명 자리 있음", depositAokrw: 30_000n * WON },
        { id: "c", shopName: "논현 고기상회", whenText: "금요일 7시 반", seatText: "4명 자리 있음", depositAokrw: 0n },
      ],
    });
    ConfirmCardSchema.parse(options);
    expect(options.say).toBe("강남역 근처 세 곳 찾았어용. 어디로 할까용?");
    expect(options.options?.map((o) => [o.title, o.sub, o.strong])).toEqual([
      ["강남 화로", "금요일 7시, 4명 자리 있음", "보증금 20,000원"],
      ["역삼 숯불집", "금요일 7시, 4명 자리 있음", "보증금 30,000원"],
      ["논현 고기상회", "금요일 7시 반, 4명 자리 있음", "보증금 없음"],
    ]);
    expect(options.options?.[0]?.button.action).toEqual({ do: "pick", optionId: "a", text: "강남 화로로 해 줘" });
    expect(options.secondary?.label).toBe("다른 데 찾아 줘");
    // 자리 없음: 대안 시간(7시 반)으로 만든 예약 심부름의 확인 카드
    const r = await reserve(FUTURE);
    const alt = { ...r.quote, quoteParams: { ...r.quote.quoteParams, startAtMs: Date.UTC(2026, 11, 8, 10, 30) } };
    const d = await svc.draft({ userId, kind: "reservation", serviceId: "reservation-mock", quote: alt });
    const noSeat = await cards.reserveNoSeat(d.errand, { wantedHourText: "7시", altHourText: "7시 반" }, { withinPermission: true });
    ConfirmCardSchema.parse(noSeat);
    expect(noSeat.say).toBe("7시는 자리가 없고 7시 반은 돼용. 7시 반으로 잡을까용?");
    expect(noSeat.primary?.label).toBe("7시 반으로 해");
    expect(noSeat.lines.map((l) => [l.label, l.value])).toEqual([["시간", "12월 8일 화요일 저녁 7시 30분"], ["인원", "4명"], ["보증금", "20,000원"]]);
    expect(noSeat.notes).toEqual([{ icon: "shield", text: "예약 서비스 권한 안이에요", chain: true }]);
    expect(noSeat.consentToken).toBeDefined();
  });
});
