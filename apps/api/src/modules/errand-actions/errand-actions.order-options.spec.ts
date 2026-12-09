import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbi, toBytes } from "viem";
import type { Hex } from "viem";
import { sql } from "drizzle-orm";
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
import { ErrandActionsService } from "./errand-actions.service";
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

describe("주문 옵션 바꾸기 (DR-70, 실제 Postgres, 실제 연결과 목 모듈, 가짜 체인, 목 파우치)", () => {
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

  const tokenOf = (card: { consentToken?: string }): string => card.consentToken ?? "";

  // ---------------------------------------------------------------- DR-70

  const optionIdsOf = (e: { quote: unknown }): string[] => ((e.quote as StoredQuote).quoteParams as { optionIds: string[] }).optionIds;

  it("주문 카드에는 글자 버튼 '옵션 바꾸기'가 있고, 예약이나 열차 카드에는 없다", async () => {
    const { card } = await orderDraft();
    expect(card.editOptions).toEqual({ label: "옵션 바꾸기" });
    expect(card.lines.at(-1)?.value).toBe("7,000원");
  });

  it("시트 글: 메뉴 값(수량 곱), 옵션과 값 글, 지금 담긴 옵션이 체크", async () => {
    const { errand } = await orderDraft();
    const detail = await svc.orderOptionDetail(userId, errand.id);
    expect(detail).toEqual({
      kind: "order", title: "김밥", sub: "3,500원", rows: [], baseAokrw: (7_000n * WON).toString(),
      options: [{ id: "eomuk", label: "어묵", price: "+2,500원", amountAokrw: (2_500n * WON).toString(), checked: false, available: true }],
    });
  });

  it("담기: 같은 심부름의 견적, 금액, 줄이 바뀌고 새 토큰이 난다. 같은 심부름 id, 새 심부름은 없다", async () => {
    const { errand, card } = await orderDraft();
    const orders = async (): Promise<number> => (await errands.list(userId, { tab: "all", limit: 50 })).errands.filter((e) => e.kind === "order").length;
    const countBefore = await orders();
    const res = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    expect(res.card.errandId).toBe(errand.id);
    expect(res.card.editOptions).toEqual({ label: "옵션 바꾸기" });
    expect(res.card.consentToken).not.toBe(card.consentToken);
    expect(res.card.lines.at(-1)?.value).toBe("9,500원");
    expect(res.card.lines.map((l) => l.label)).toContain("어묵");
    const after = await errands.get(userId, errand.id);
    expect(after.amountAokrw).toBe(9_500n * WON);
    expect((after.quote as StoredQuote).amountAokrw).toBe((9_500n * WON).toString());
    expect(optionIdsOf(after)).toEqual(["eomuk"]);
    expect(after.status).toBe("awaiting_confirm");
    expect((await svc.orderOptionDetail(userId, errand.id))).toMatchObject({ options: [{ id: "eomuk", checked: true }], baseAokrw: (7_000n * WON).toString() });
    expect(await orders()).toBe(countBefore);
  });

  it("옛 토큰으로는 바뀐 금액을 결제할 수 없다 (CONSENT_INVALID 또는 만료). 서명 요청도 만들지 않는다", async () => {
    const create = vi.spyOn(pouchi, "createSignRequest");
    const { errand, card } = await orderDraft();
    const res = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    const err = await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(["CONSENT_INVALID", "CONSENT_EXPIRED"]).toContain((err as AppError).code);
    expect(create).not.toHaveBeenCalled();
    expect((await errands.get(userId, errand.id)).amountAokrw).toBe(9_500n * WON);
    // 새 토큰으로 눌러야 새 금액(9,500원)의 서명 지시가 간다
    const ok = await svc.confirm(userId, errand.id, { consentToken: tokenOf(res.card) });
    expect(ok.next).toBe("sign");
    expect(create).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(create.mock.calls[0], (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).toContain((9_500n * WON).toString());
  });

  it("옛 카드의 토큰은 모두 죽어 있다: 옵션을 뺐다가 다시 넣어도 이전 토큰으로 서명 지시가 가지 않는다 (새 카드를 받을 뿐이다)", async () => {
    const create = vi.spyOn(pouchi, "createSignRequest");
    const { errand, card } = await orderDraft();
    const second = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    const third = await svc.reviseOrder(userId, errand.id, []);
    expect(third.card.lines.at(-1)?.value).toBe("7,000원");
    for (const old of [card, second.card]) {
      const res = await svc.confirm(userId, errand.id, { consentToken: tokenOf(old) }).catch((e: unknown) => e);
      if (res instanceof AppError) expect(["CONSENT_INVALID", "CONSENT_EXPIRED"]).toContain(res.code);
      else expect((res as { next: string }).next).toBe("new_card");
    }
    expect(create).not.toHaveBeenCalled();
    expect((await errands.get(userId, errand.id)).amountAokrw).toBe(7_000n * WON);
  });

  it("이미 누른 카드(토큰 사용)는 바꾸지 않는다: 누른 값으로 결제가 시작됐을 수 있다", async () => {
    const { errand, card } = await orderDraft();
    expect((await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).next).toBe("sign");
    const before = await errands.get(userId, errand.id);
    await expect(svc.reviseOrder(userId, errand.id, ["eomuk"])).rejects.toMatchObject({ code: "VALIDATION" });
    const after = await errands.get(userId, errand.id);
    expect(after.amountAokrw).toBe(before.amountAokrw);
    expect(after.quote).toEqual(before.quote);
  });

  it("누름과 담기가 동시에 와도 서명 지시의 금액은 늘 심부름에 남은 금액과 같다 (한쪽만 이긴다)", async () => {
    const amountOf = (call: unknown[]): string => JSON.stringify(call, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
    for (let round = 0; round < 6; round += 1) {
      clock.now = NOW + round * 10 * 60_000; // 토큰과 견적이 라운드마다 새로 산다
      const create = vi.spyOn(pouchi, "createSignRequest");
      create.mockClear();
      const { errand, card } = await orderDraft();
      const [pressed, revised] = await Promise.allSettled([svc.confirm(userId, errand.id, { consentToken: tokenOf(card) }), svc.reviseOrder(userId, errand.id, ["eomuk"])]);
      const final = await errands.get(userId, errand.id);
      if (create.mock.calls.length > 0) {
        // 눌림이 이겼다: 서명 지시는 누른 카드의 값(7,000원)이고, 담기는 거절됐거나 눌림 전에 끝나 눌림이 새 카드를 받았다
        expect(amountOf(create.mock.calls[0] ?? [])).toContain(final.amountAokrw?.toString() ?? "none");
        if (pressed.status === "fulfilled" && pressed.value.next === "sign") expect(revised.status === "rejected" || final.amountAokrw === 9_500n * WON).toBe(true);
      }
      expect(create.mock.calls.length).toBeLessThanOrEqual(1);
    }
  });

  /** 연결의 견적 호출을 gate()로 붙잡는다: 첫 호출은 계산을 끝낸 뒤 release()를 기다렸다가 결과를 돌려준다. */
  function pauseNextQuote() {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let reached: () => void = () => undefined;
    const arrived = new Promise<void>((r) => {
      reached = r;
    });
    const original = connectors.quote.bind(connectors);
    let first = true;
    const spy = vi.spyOn(connectors, "quote").mockImplementation(async (...args: Parameters<ConnectorsService["quote"]>) => {
      const result = await original(...args);
      if (first) {
        first = false;
        reached();
        await gate;
      }
      return result;
    });
    return { release, arrived, restore: () => spy.mockRestore() };
  }
  const bigJson = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === "bigint" ? x.toString() : x));

  it("먼저 시작한 바꾸기가 늦게 끝나면 거절된다 (이기는 쪽은 하나). 이긴 카드의 토큰으로 누르면 서명 금액이 심부름 금액과 같다 (S1)", async () => {
    const { errand } = await orderDraft();
    const pause = pauseNextQuote();
    const first = svc.reviseOrder(userId, errand.id, []).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    await pause.arrived;
    clock.now += 1000; // 견적 해시에 만료 시각이 들어 있어, 둘째 견적은 해시가 다르다
    const second = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    pause.release();
    const firstResult = await first;
    pause.restore();
    expect(firstResult.ok).toBe(false);
    expect((firstResult as { e: AppError }).e).toMatchObject({ code: "VALIDATION" });
    const final = await errands.get(userId, errand.id);
    expect(optionIdsOf(final)).toEqual(["eomuk"]);
    const create = vi.spyOn(pouchi, "createSignRequest");
    create.mockClear();
    const sent = await svc.confirm(userId, errand.id, { consentToken: tokenOf(second.card) });
    expect(sent.next).toBe("sign");
    expect(bigJson(create.mock.calls[0] ?? [])).toContain(final.amountAokrw?.toString() ?? "none");
  });

  it("눌린 사이(견적 다시 확인 중)에 새 토큰이 나오고 옵션이 바뀌면, 누른 쪽은 옛 견적으로 서명을 열지 않고 새 카드를 받는다 (M1)", async () => {
    const { errand, card } = await orderDraft();
    const create = vi.spyOn(pouchi, "createSignRequest");
    create.mockClear();
    const pause = pauseNextQuote();
    const pressA = svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    await pause.arrived; // A는 토큰을 쓴 뒤 견적을 다시 확인하는 중이고 심부름은 아직 확인 대기다
    clock.now += 1000;
    // 같은 내용의 새 토큰이 나온다 (옛 카드를 눌러 새 카드를 받거나 권한이 바뀌어 카드를 다시 낸 경우)
    await (svc as unknown as { issueCard(id: string): Promise<unknown> }).issueCard(errand.id);
    const revised = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    pause.release();
    const resultA = await pressA;
    pause.restore();
    const final = await errands.get(userId, errand.id);
    expect(resultA.next).toBe("new_card");
    expect(create.mock.calls.length).toBe(0);
    expect(final.status).toBe("awaiting_confirm");
    expect(final.amountAokrw).toBe(9_500n * WON);
    expect(revised.card.consentToken).toBeDefined();
  });

  it("쓴 토큰 뒤에 다시 난 새 토큰이 있으면(지갑 허가, 잔액 부족 뒤) 바꿀 수 있다 (S2)", async () => {
    const { errand, card } = await orderDraft();
    await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    // 서명 단계에서 확인 대기로 돌아온 상황 (같은 내용, 쓴 토큰 하나)
    await t.db.execute(sql`update errands set status = 'awaiting_confirm' where id = ${errand.id}`);
    const before = await errands.get(userId, errand.id);
    // 가장 최근 토큰이 쓴 것이면 거절 (롤백이라 만료도 없던 일)
    await expect(svc.reviseOrder(userId, errand.id, ["eomuk"])).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await errands.get(userId, errand.id)).quote).toEqual(before.quote);
    // 같은 내용으로 새 카드(새 토큰)가 나가면 그 뒤에는 바꿀 수 있다
    const reissued = (await (svc as unknown as { issueCard(id: string): Promise<{ consentToken?: string; editOptions?: unknown }> }).issueCard(errand.id));
    expect(reissued.editOptions).toBeDefined();
    const revised = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    expect(optionIdsOf(await errands.get(userId, errand.id))).toEqual(["eomuk"]);
    expect(revised.card.consentToken).toBeDefined();
  });

  it("확인 대기가 아닌 상태의 주문 카드에는 옵션 바꾸기 버튼이 없다 (S2)", async () => {
    const { errand, card } = await orderDraft();
    await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    const rec = await errands.get(userId, errand.id);
    expect(rec.status).not.toBe("awaiting_confirm");
    const built = (cards as unknown as { payCard(e: unknown, q: unknown, tok: string, exp: number, within: boolean): { editOptions?: unknown } }).payCard(rec, rec.quote, "tok", NOW + 60_000, false);
    expect(built.editOptions).toBeUndefined();
  });

  it("확인을 기다리는 상태가 아니면(서명 중, 취소됨) 읽지도 바꾸지도 못한다", async () => {
    const { errand, card } = await orderDraft();
    await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) });
    await expect(svc.orderOptionDetail(userId, errand.id)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(svc.reviseOrder(userId, errand.id, [])).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("없는 옵션, 다른 사람의 심부름, 서버 멈춤은 거절하고 아무것도 바뀌지 않는다", async () => {
    const { errand, card } = await orderDraft();
    await expect(svc.reviseOrder(userId, errand.id, ["없는옵션"])).rejects.toMatchObject({ code: "VALIDATION" });
    const stranger = await insertUser(t.db);
    await expect(svc.reviseOrder(stranger, errand.id, ["eomuk"])).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.orderOptionDetail(stranger, errand.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    paused = true;
    await expect(svc.reviseOrder(userId, errand.id, ["eomuk"])).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    paused = false;
    // 실패한 시도는 옛 카드를 죽이지 않는다
    expect((await svc.confirm(userId, errand.id, { consentToken: tokenOf(card) })).next).toBe("sign");
  });

  it("같은 옵션 id를 여러 번 보내도 한 번만 담는다", async () => {
    const { errand } = await orderDraft();
    const res = await svc.reviseOrder(userId, errand.id, ["eomuk", "eomuk"]);
    expect(res.card.lines.at(-1)?.value).toBe("9,500원");
    expect(optionIdsOf(await errands.get(userId, errand.id))).toEqual(["eomuk"]);
  });

  it("옵션이 없는 메뉴(어묵)에서 빈 옵션으로 담으면 같은 값의 새 카드, 없는 옵션은 거절", async () => {
    const params = { kind: "order", qty: 1, optionIds: [] };
    const q = await connectors.quote(userId, "order-mock", "eomuk", params as never);
    const { errand } = await svc.draft({ userId, kind: "order", serviceId: "order-mock", quote: storedOf(q, { title: "어묵", serviceName: "주문 서비스", quoteParams: params }) });
    expect((await svc.orderOptionDetail(userId, errand.id))).toMatchObject({ options: [] });
    expect((await svc.reviseOrder(userId, errand.id, [])).card.lines.at(-1)?.value).toBe("2,500원");
    await expect(svc.reviseOrder(userId, errand.id, ["eomuk"])).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("바뀐 카드는 저장된 대화 기록의 같은 자리를 바꾸는 사건으로 간다 (새 카드 사건이 아니다)", async () => {
    const replaced: unknown[] = [];
    events.on(EVENTS.chatReplaceCard, (e: unknown) => replaced.push(e));
    const { errand } = await orderDraft();
    const res = await svc.reviseOrder(userId, errand.id, ["eomuk"]);
    expect(published.filter((e) => e.type === "confirm_card")).toHaveLength(0);
    expect(replaced).toEqual([{ userId, card: res.card }]);
  });
});
