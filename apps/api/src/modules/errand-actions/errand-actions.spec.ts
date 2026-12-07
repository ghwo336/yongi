import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { API_ROUTES, AppError, ConfirmCardSchema, errandRefToBytes32, onchainServiceId } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbi, toBytes } from "viem";
import type { Hex } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import type { ChainReader, RouterLog, RouterPayment, SimulateResult } from "../chain/chain-reader";
import type { CallsService } from "../calls/calls.service";
import { CardsService } from "../cards/cards.service";
import type { StoredQuote } from "../cards/errand-record";
import type { ConnectorsService } from "../connectors/connectors.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import type { MarketService } from "../market/market.service";
import type { NotificationsService } from "../notifications/notifications.service";
import { MockPouchiAdapter } from "../pouchi/mock-pouchi.adapter";
import { PaymentService } from "../payment/payment.service";
import type { UsersService } from "../users/users.service";
import { ErrandActionsController } from "./errand-actions.controller";
import { ErrandActionsService, JOB_REFUND_WATCH, JOB_STATUS_POLL } from "./errand-actions.service";
import type { PortQuote } from "./connector-port";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const PAYEE = "0x00000000000000000000000000000000000000d4" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ENTRY_POINT = "0x00000000000000000000000000000000000000e7" as Address;
const WON = 10n ** 18n;
const HASH = ("0x" + "ab".repeat(32)) as Hex;
const TX = keccak256(toBytes("tx-1"));
const SERVICE = "order-mock";
const NOW = 1_800_000_000_000;
const ENTRY_POINT_ABI = parseAbi(["event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)"]);

const QUOTE: StoredQuote = {
  title: "점심, 김밥 외 1개",
  sub: "주문 서비스, 오후 12:10",
  serviceName: "주문 서비스",
  amountAokrw: (9_500n * WON).toString(),
  quoteHash: HASH,
  offerRef: "offer-1",
  quoteParams: { kind: "order", qty: 2, optionIds: [] },
  lines: [
    { label: "김밥 2줄", qty: 2, unitAokrw: (3_500n * WON).toString(), amountAokrw: (7_000n * WON).toString() },
    { label: "어묵", qty: 1, unitAokrw: (2_500n * WON).toString(), amountAokrw: (2_500n * WON).toString() },
  ],
};

function userOpLog(sender: Address) {
  return {
    address: ENTRY_POINT,
    topics: encodeEventTopics({ abi: ENTRY_POINT_ABI, eventName: "UserOperationEvent", args: { userOpHash: keccak256(toBytes("op")), sender, paymaster: PAYEE } }),
    data: encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, true, 1n, 1n]),
  };
}

/** 체인 읽기를 흉내 낸다 (실제 네트워크 없음): 잔액, dry run 결과, 결제 기록, 로그, 영수증을 시험이 정한다. */
function fakeChain() {
  const f = {
    balance: 100_000n * WON,
    simulate: { ok: true } as SimulateResult,
    status: { active: true, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604800, expiresAtMs: 0, used: 0n, resetAtMs: 0 },
    payments: new Map<Hex, RouterPayment>(),
    logs: [] as RouterLog[],
    chain: undefined as unknown as ChainReader,
  };
  const none: RouterPayment = { payer: WALLET, serviceId: ("0x" + "00".repeat(32)) as Hex, payee: PAYEE, amount: 0n, paidAtMs: 0, status: "none", quoteHash: ("0x" + "00".repeat(32)) as Hex };
  f.chain = {
    routerAddress: () => ROUTER,
    routerFromBlock: () => 10n,
    entryPointAddress: () => ENTRY_POINT,
    balance: async () => f.balance,
    simulate: async () => f.simulate,
    latestBlock: async () => ({ number: 99n, timestampMs: 0 }),
    blockTimestampMs: async () => NOW,
    receipt: async () => ({ status: "success", logs: [userOpLog(WALLET)] }),
    router: {
      serviceStatus: async () => f.status,
      payment: async (ref: Hex) => f.payments.get(ref) ?? none,
      txLogs: async (tx: Hex) => f.logs.filter((l) => l.txHash === tx),
      logs: async (range: { errandRef?: Hex; names?: readonly string[] }) => f.logs.filter((l) => l.args["errandRef"] === range.errandRef && (range.names === undefined || range.names.includes(l.name))),
    },
  } as unknown as ChainReader;
  return f;
}

describe("ErrandActionsService (실제 Postgres, 체인은 가짜 전송, 파우치는 목)", () => {
  let t: TestDb;
  let userId: string;
  let otherUser: string;
  const clock = { now: NOW, nowMs() { return this.now; } };
  let f: ReturnType<typeof fakeChain>;
  let pouchi: MockPouchiAdapter;
  let events: EventEmitter2;
  let published: ChatEvent[];
  let svc: ErrandActionsService;
  let errands: ErrandsService;
  let consent: ConsentService;
  let cards: CardsService;
  let payment: PaymentService;
  let currentQuote: PortQuote;
  const connectors = { quote: vi.fn(), place: vi.fn(), status: vi.fn(), cancel: vi.fn() };
  const jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) };
  const users = { walletOf: async () => WALLET, pouchiWalletIdOf: async () => "wallet-1", isServerPaused: async () => false, get: async () => ({ yongiName: "꽃용이" }) };

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    t = await createTestDb();
    userId = await insertUser(t.db);
    otherUser = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  beforeEach(() => {
    f = fakeChain();
    pouchi = new MockPouchiAdapter(clock);
    events = new EventEmitter2();
    published = [];
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, new JobsService(testConfig({ databaseUrl: t.url })));
    cards = new CardsService(consent, users as unknown as UsersService, clock);
    payment = new PaymentService(f.chain, pouchi);
    currentQuote = {
      offerRef: "offer-1",
      amountAokrw: 9_500n * WON,
      quoteHash: HASH,
      expiresAtMs: NOW + 600_000,
      lines: QUOTE.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: BigInt(l.unitAokrw), amountAokrw: BigInt(l.amountAokrw) })),
    };
    connectors.quote.mockReset().mockImplementation(async () => currentQuote);
    connectors.place.mockReset().mockResolvedValue({ externalRef: "ORD-1", substep: "accepted", nextStepAtMs: NOW + 60_000 });
    connectors.status.mockReset().mockResolvedValue({ substep: "cooking" });
    connectors.cancel.mockReset().mockResolvedValue({ cancelled: true, refundable: true });
    jobs.register.mockReset();
    jobs.enqueue.mockReset().mockResolvedValue(true);
    svc = new ErrandActionsService(
      errands,
      cards,
      consent,
      payment,
      {} as CallsService,
      connectors as unknown as ConnectorsService,
      users as unknown as UsersService,
      {} as NotificationsService,
      jobs as unknown as JobsService,
      {} as MarketService,
      events,
      clock,
    );
  });

  async function draft(over: Partial<StoredQuote> = {}) {
    return svc.draft({ userId, kind: "order", serviceId: SERVICE, quote: { ...QUOTE, ...over } });
  }

  /** 체인에 이 결제가 있는 것처럼 꾸민다 (지갑이 서명해 거래가 들어간 뒤). `over`로 값을 어긋나게 할 수 있다. */
  function chainPaid(errandId: string, over: { amount?: bigint; payer?: Address } = {}, logIndex = 3): Hex {
    const ref = errandRefToBytes32(errandId);
    const amount = over.amount ?? 9_500n * WON;
    // 거래 해시는 거래마다 다르다 (errand_events는 (txHash, logIndex)가 유일하다)
    const tx = keccak256(toBytes("tx-" + errandId));
    f.payments.set(ref, { payer: over.payer ?? WALLET, serviceId: onchainServiceId(SERVICE), payee: PAYEE, amount, paidAtMs: NOW, status: "paid", quoteHash: HASH });
    f.logs.push({ name: "ErrandPaid", args: { errandRef: ref, payer: over.payer ?? WALLET, serviceId: onchainServiceId(SERVICE), payee: PAYEE, amount, quoteHash: HASH }, txHash: tx, logIndex, blockNumber: 42n });
    return tx;
  }

  const asSign = (r: Awaited<ReturnType<ErrandActionsService["confirm"]>>) => {
    if (r.next !== "sign") throw new Error("서명 지시가 아니다: " + r.next);
    return r.step;
  };

  describe("확인 (confirm)", () => {
    it("초안: 확인 카드는 스키마를 통과하고 심부름은 awaiting_confirm", async () => {
      const { errand, card } = await draft();
      ConfirmCardSchema.parse(card);
      expect(errand).toMatchObject({ status: "awaiting_confirm", amountAokrw: 9_500n * WON });
      expect(card.consentToken).toBeDefined();
    });

    it("통과하면 서명 지시를 주고 심부름은 running.signing, 서명 요청은 errandRef가 멱등 키", async () => {
      const { errand, card } = await draft();
      const res = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
      const step = asSign(res);
      expect(step.sign.mode).toBe("request");
      expect(step.summary.map((l) => l.label)).toEqual(["받는 곳", "무엇", "금액"]);
      const now = await errands.get(userId, errand.id);
      expect(now).toMatchObject({ status: "running", substep: "signing" });
      expect(now.signRequestId).toBe(step.sign.mode === "request" ? step.sign.requestId : "");
      const req = await pouchi.getSigningRequest(now.signRequestId ?? "");
      expect(req.idempotencyKey).toMatch(new RegExp("^" + errandRefToBytes32(errand.id) + ":[0-9a-f]{8}$"));
      expect(published.some((e) => e.type === "live_card" && e.live.state === "paying" && e.live.title === "점심 들고 오는 중")).toBe(true);
    });

    it("같은 토큰으로 다시 누르면 첫 결과(같은 서명 요청)를 준다, 새 요청은 없다", async () => {
      const { errand, card } = await draft();
      const first = asSign(await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" }));
      const second = asSign(await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" }));
      expect(second.sign).toEqual(first.sign);
    });

    it("동시에 두 번 눌러도 서명 요청은 하나", async () => {
      const { errand, card } = await draft();
      const token = card.consentToken ?? "";
      const [a, b] = await Promise.allSettled([svc.confirm(userId, errand.id, { consentToken: token }), svc.confirm(userId, errand.id, { consentToken: token })]);
      const sign = (r: PromiseSettledResult<Awaited<ReturnType<ErrandActionsService["confirm"]>>>) => (r.status === "fulfilled" && r.value.next === "sign" ? r.value.step.sign : null);
      expect(sign(a)).not.toBeNull();
      if (sign(b) !== null) expect(sign(b)).toEqual(sign(a));
      const req = await pouchi.getSigningRequest((await errands.get(userId, errand.id)).signRequestId ?? "");
      expect(req.idempotencyKey).toMatch(new RegExp("^" + errandRefToBytes32(errand.id) + ":[0-9a-f]{8}$"));
    });

    it("남의 심부름은 NOT_FOUND, 다른 심부름의 토큰은 CONSENT_INVALID", async () => {
      const a = await draft();
      const b = await draft();
      await expect(svc.confirm(otherUser, a.errand.id, { consentToken: a.card.consentToken ?? "" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(svc.confirm(userId, a.errand.id, { consentToken: b.card.consentToken ?? "" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
      await expect(svc.confirm(userId, a.errand.id, { consentToken: "없는 토큰" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    });

    it("카드 값이 바뀐 뒤의 옛 토큰은 거절 (내용 해시)", async () => {
      const { errand, card } = await draft();
      await errands.replaceQuote(errand.id, { ...QUOTE, amountAokrw: (1_000n * WON).toString() }, 1_000n * WON);
      await expect(svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    });

    it("만료된 토큰은 새 카드 (new_card), 새 토큰으로 다시 누를 수 있다", async () => {
      const { errand, card } = await draft();
      clock.now = NOW + 6 * 60_000;
      try {
        const res = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
        expect(res.next).toBe("new_card");
        if (res.next !== "new_card") return;
        expect(res.card.consentToken).not.toBe(card.consentToken);
        clock.now = NOW + 6 * 60_000;
        expect(asSign(await svc.confirm(userId, errand.id, { consentToken: res.card.consentToken ?? "" })).sign.mode).toBe("request");
      } finally {
        clock.now = NOW;
      }
    });

    it("가격이 바뀌면 QUOTE 다시 확인에서 새 카드, 견적이 새 값으로 바뀐다 (서명은 열지 않는다)", async () => {
      const { errand, card } = await draft();
      currentQuote = { ...currentQuote, amountAokrw: 10_500n * WON, quoteHash: keccak256(toBytes("q2")), lines: [{ label: "김밥 2줄", qty: 2, unitAokrw: 5_250n * WON, amountAokrw: 10_500n * WON }] };
      const res = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
      expect(res.next).toBe("new_card");
      const now = await errands.get(userId, errand.id);
      expect(now).toMatchObject({ status: "awaiting_confirm", amountAokrw: 10_500n * WON });
      expect(f.simulate).toEqual({ ok: true });
      expect(pouchi.getSigningRequest).toBeDefined();
      expect(now.signRequestId ?? null).toBeNull();
    });

    it("연결이 견적을 못 주면 막힘 카드 (연결 오류 코드 그대로)", async () => {
      const { errand, card } = await draft();
      connectors.quote.mockRejectedValue(new AppError("OFFER_SOLD_OUT", "매진"));
      const res = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
      expect(res).toMatchObject({ next: "blocked", code: "OFFER_SOLD_OUT" });
      expect((await errands.get(userId, errand.id)).status).toBe("blocked");
    });

    it("견적에 offerRef가 없으면 거절 (다시 확인할 수 없다)", async () => {
      const { errand, card } = await draft({ offerRef: undefined });
      await expect(svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" })).rejects.toMatchObject({ code: "INTERNAL" });
    });

    describe("막힘: 이유마다 막힘 카드와 blocked 상태, 서명은 열지 않는다", () => {
      const cases: Array<{ name: string; setup: (g: ReturnType<typeof fakeChain>) => void; code: string; line?: string }> = [
        {
          name: "한 번에 쓸 돈 (층 1)",
          setup: (g) => (g.simulate = { ok: false, error: { source: "pcl", name: "ExceededAgentTransferLimit", args: [], code: "CHAIN_PER_TX_LIMIT", named: { max: 5_000n * WON, value: 9_500n * WON } } }),
          code: "CHAIN_PER_TX_LIMIT",
          line: "한 번에 쓸 돈",
        },
        {
          name: "서비스 기간 한도 (used는 serviceStatus에서)",
          setup: (g) => {
            g.status = { ...g.status, periodLimit: 100_000n * WON, used: 96_500n * WON };
            g.simulate = { ok: false, error: { source: "router", name: "ExceededServicePeriodLimit", args: [], code: "CHAIN_SERVICE_PERIOD_LIMIT", named: { limit: 100_000n * WON, wouldBeUsed: 106_000n * WON, resetAt: 1n } } };
          },
          code: "CHAIN_SERVICE_PERIOD_LIMIT",
          line: "지금까지 씀",
        },
        { name: "서비스 꺼짐", setup: (g) => (g.simulate = { ok: false, error: { source: "router", name: "ServiceDisabled", args: [], code: "CHAIN_SERVICE_DISABLED", named: {} } }), code: "CHAIN_SERVICE_DISABLED" },
        { name: "체인 멈춤", setup: (g) => (g.simulate = { ok: false, error: { source: "router", name: "WalletPaused", args: [], code: "CHAIN_PAUSED", named: {} } }), code: "CHAIN_PAUSED" },
        { name: "잔액 부족 (dry run 전에)", setup: (g) => (g.balance = 4_000n * WON), code: "CHAIN_INSUFFICIENT_FUNDS", line: "모자란 돈" },
      ];
      for (const c of cases) {
        it(c.name, async () => {
          c.setup(f);
          const { errand, card } = await draft();
          const res = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
          expect(res.next).toBe("blocked");
          if (res.next !== "blocked") return;
          expect(res.code).toBe(c.code);
          ConfirmCardSchema.parse(res.card);
          expect(res.card.consentToken).toBeUndefined();
          expect(res.card.action).toBe("none");
          if (c.line !== undefined) expect(res.card.lines.map((l) => l.label)).toContain(c.line);
          const now = await errands.get(userId, errand.id);
          expect(now).toMatchObject({ status: "blocked", errorCode: c.code });
          expect(now.signRequestId ?? null).toBeNull();
        });
      }

      it("서비스 기간 한도 카드는 serviceStatus의 used와 한도를 그대로 보인다", async () => {
        f.status = { ...f.status, periodLimit: 100_000n * WON, used: 96_500n * WON };
        f.simulate = { ok: false, error: { source: "router", name: "ExceededServicePeriodLimit", args: [], code: "CHAIN_SERVICE_PERIOD_LIMIT", named: { limit: 100_000n * WON, wouldBeUsed: 106_000n * WON } } };
        const { errand, card } = await draft();
        const res = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
        if (res.next !== "blocked") throw new Error("막힘이 아니다");
        expect(res.card.lines).toEqual(expect.arrayContaining([{ label: "합쳐서 쓸 돈", value: "100,000원" }, { label: "지금까지 씀", value: "96,500원" }]));
      });
    });

    it("처음 쓰는 서비스(한도 0)는 grant, 심부름은 그대로 확인 기다림. 한도를 올린 뒤(perms.changed) 새 확인 카드가 대화로 간다", async () => {
      f.status = { ...f.status, periodLimit: 0n, enabled: false };
      f.simulate = { ok: false, error: { source: "router", name: "ExceededServicePeriodLimit", args: [], code: "CHAIN_SERVICE_PERIOD_LIMIT", named: { limit: 0n, wouldBeUsed: 9_500n * WON, resetAt: 0n } } };
      const grantUser = await insertUser(t.db);
      const { errand, card } = await svc.draft({ userId: grantUser, kind: "order", serviceId: SERVICE, quote: QUOTE });
      expect(await svc.confirm(grantUser, errand.id, { consentToken: card.consentToken ?? "" })).toEqual({ next: "grant", serviceId: SERVICE });
      expect((await errands.get(grantUser, errand.id)).status).toBe("awaiting_confirm");
      await svc.onPermsChanged({ userId: grantUser, serviceId: SERVICE });
      const issued = published.filter((e) => e.type === "confirm_card");
      expect(issued).toHaveLength(1);
      const fresh = issued[0];
      if (fresh?.type !== "confirm_card") throw new Error();
      expect(fresh.card.consentToken).not.toBe(card.consentToken);
    });

    it("서명 요청을 못 만들면(POUCHI_BUSY) 실패로 두고 던진다, 같은 카드를 다시 누르면 같은 키로 이어진다", async () => {
      const { errand, card } = await draft();
      const spy = vi.spyOn(pouchi, "createSignRequest").mockRejectedValueOnce(new AppError("POUCHI_BUSY", "다른 요청이 걸려 있다"));
      await expect(svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" })).rejects.toMatchObject({ code: "POUCHI_BUSY" });
      expect(await errands.get(userId, errand.id)).toMatchObject({ status: "failed", errorCode: "POUCHI_BUSY" });
      spy.mockRestore();
      const again = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
      expect(asSign(again).sign.mode).toBe("request");
      expect((await errands.get(userId, errand.id)).status).toBe("running");
    });
  });

  describe("판정 (complete)와 결제 뒤", () => {
    async function signed() {
      const { errand, card } = await draft();
      const step = asSign(await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" }));
      return { errand, requestId: step.sign.mode === "request" ? step.sign.requestId : "" };
    }

    it("정상: 승인, 체인 영수증과 로그가 맞으면 paid, 영수증 저장, 접수(place) 한 번, 진행 카드, 목 진행 확인 작업", async () => {
      const { errand, requestId } = await signed();
      const tx = chainPaid(errand.id);
      pouchi.approve(requestId, tx);
      const res = await svc.complete(userId, errand.id, { result: { txHash: tx } });
      expect(res.errand).toMatchObject({ status: "waiting_external" });
      expect(connectors.place).toHaveBeenCalledTimes(1);
      const [placeUser, placeService, placeRef, , paid] = connectors.place.mock.calls[0] ?? [];
      expect([placeUser, placeService, placeRef]).toEqual([userId, SERVICE, errand.id]);
      expect(paid).toMatchObject({ errandRef: errand.id, txHash: tx, logIndex: 3, payer: WALLET, amountAokrw: 9_500n * WON });
      const detail = await errands.getDetail(userId, errand.id);
      expect(detail.receipt).toMatchObject({ kind: "pay", amount: "9,500원", proofs: ["주문 서비스에 준 권한 안"] });
      expect(detail.errand).toMatchObject({ status: "waiting_external", substep: "accepted" });
      expect(detail.cancellable).toBe(true);
      const live = published.filter((e) => e.type === "live_card").at(-1);
      expect(live).toMatchObject({ live: { state: "waiting", title: "점심 들고 오는 중", sub: "주문 서비스, 9,500원" } });
      expect(live?.type === "live_card" ? live.live.checks?.map((c) => c.state) : []).toEqual(["pass", "wait", "todo", "todo"]);
      expect(jobs.enqueue).toHaveBeenCalledWith(JOB_STATUS_POLL, errand.id + ":" + (NOW + 60_000), { errandId: errand.id }, new Date(NOW + 60_000));
    });

    it("complete를 두 번 눌러도 paid는 한 번, 접수도 한 번", async () => {
      const { errand, requestId } = await signed();
      const tx = chainPaid(errand.id);
      pouchi.approve(requestId, tx);
      await svc.complete(userId, errand.id, { result: { txHash: tx } });
      await svc.complete(userId, errand.id, { result: { txHash: tx } });
      expect(connectors.place).toHaveBeenCalledTimes(1);
      expect((await errands.eventsOf(errand.id)).filter((e) => e.type === "paid")).toHaveLength(1);
    });

    it("해시 없이 complete: 체인에서 errandRef로 찾아 판정한다", async () => {
      const { errand, requestId } = await signed();
      pouchi.approve(requestId, chainPaid(errand.id));
      const res = await svc.complete(userId, errand.id, { result: {} });
      expect(res.errand.status).toBe("waiting_external");
    });

    it("다른 해시로 complete: 앱 해시는 증거가 아니다 (체인이 같은 결과면 체인 기준으로 같은 해시가 쓰인다)", async () => {
      const { errand, requestId } = await signed();
      const real = chainPaid(errand.id);
      pouchi.approve(requestId, real);
      await svc.complete(userId, errand.id, { result: { txHash: keccak256(toBytes("가짜")) } });
      expect((await errands.get(userId, errand.id)).status).toBe("waiting_external");
      const paid = (await errands.getDetail(userId, errand.id)).errand;
      expect(paid.status).toBe("waiting_external");
      const row = await t.pool.query("select tx_hash from errands where id = $1", [errand.id]);
      expect(row.rows[0].tx_hash).toBe(real);
    });

    it("체인에 결제가 없고 파우치가 거절: failed POUCHI_USER_CANCELLED, 같은 카드를 다시 누르면 같은 키로 서명 지시", async () => {
      const { errand, card, requestId } = await (async () => {
        const d = await draft();
        const step = asSign(await svc.confirm(userId, d.errand.id, { consentToken: d.card.consentToken ?? "" }));
        return { errand: d.errand, card: d.card, requestId: step.sign.mode === "request" ? step.sign.requestId : "" };
      })();
      pouchi.reject(requestId);
      const res = await svc.complete(userId, errand.id, { result: {} });
      expect(res.errand).toMatchObject({ status: "failed" });
      expect(await errands.get(userId, errand.id)).toMatchObject({ errorCode: "POUCHI_USER_CANCELLED" });
      expect(connectors.place).not.toHaveBeenCalled();
      const again = await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
      expect(asSign(again).sign.mode).toBe("request");
      expect((await errands.get(userId, errand.id)).status).toBe("running");
    });

    it("승인했지만 아직 체인에 안 보임(시간 초과): 상태 그대로, 'submitted'만 적고 새 결제는 없다", async () => {
      const { errand, requestId } = await signed();
      pouchi.approve(requestId, TX);
      const res = await svc.complete(userId, errand.id, { result: { txHash: TX } });
      expect(res.errand.status).toBe("running");
      expect(await errands.get(userId, errand.id)).toMatchObject({ status: "running", substep: "submitted" });
      expect(connectors.place).not.toHaveBeenCalled();
      // 같은 카드가 "확인하는 중"으로 바뀐다 (Checking, DR-43): 꼬리표와 한 줄뿐, 같은 errandId라 앱이 그 자리에서 바꾼다
      const checking = published.filter((e) => e.type === "live_card" && e.live.state === "checking");
      expect(checking).toHaveLength(1);
      expect(checking[0]).toMatchObject({ live: { errandId: errand.id, tag: { label: "확인하는 중", tone: "muted" }, note: "결제 결과를 기다리고 있어요" } });
      // 같은 승인으로 한 번 더 물어도 카드는 다시 나가지 않는다
      await svc.complete(userId, errand.id, { result: { txHash: TX } });
      expect(published.filter((e) => e.type === "live_card" && e.live.state === "checking")).toHaveLength(1);
    });

    it("체인 기록이 카드와 다르면(금액) 풀지 않은 채 둔다: unresolved + 운영 알림, paid 없음", async () => {
      const { errand, requestId } = await signed();
      pouchi.approve(requestId, chainPaid(errand.id, { amount: 1n * WON }));
      const res = await svc.complete(userId, errand.id, { result: { txHash: TX } });
      expect(res.errand.status).toBe("running");
      expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining("결제 판정을 풀지 못했다"));
      expect((await errands.eventsOf(errand.id)).some((e) => e.type === "paid")).toBe(false);
      expect(connectors.place).not.toHaveBeenCalled();
    });

    it("구독 회차는 결제가 확인되면 접수 없이 done, 다녀옴 말풍선", async () => {
      const d = await svc.draft({ userId, kind: "subscription_charge", serviceId: SERVICE, quote: { ...QUOTE, title: "구독 1회차" } });
      const step = asSign(await svc.confirm(userId, d.errand.id, { consentToken: d.card.consentToken ?? "" }));
      pouchi.approve(step.sign.mode === "request" ? step.sign.requestId : "", chainPaid(d.errand.id));
      const res = await svc.complete(userId, d.errand.id, { result: {} });
      expect(res.errand.status).toBe("done");
      expect(connectors.place).not.toHaveBeenCalled();
      expect(published.some((e) => e.type === "result" && e.receipt)).toBe(true);
    });

    it("체인 로그 작업: 앱이 complete를 못 불러도 같은 판정, 같은 로그 두 번이면 한 번 (접수도 한 번)", async () => {
      const { errand, requestId } = await signed();
      // 인덱서 경로도 파우치가 승인한 해시와 맞춰 본다
      pouchi.approve(requestId, chainPaid(errand.id));
      await svc.onChainLog(errand.id, "paid");
      await svc.onChainLog(errand.id, "paid");
      expect((await errands.eventsOf(errand.id)).filter((e) => e.type === "paid")).toHaveLength(1);
      expect(connectors.place).toHaveBeenCalledTimes(1);
      expect((await errands.get(userId, errand.id)).status).toBe("waiting_external");
    });

    it("체인 로그 작업은 카드와 다른 결제(남이 같은 errandRef로 낸 다른 금액)를 믿지 않는다", async () => {
      const { errand } = await signed();
      chainPaid(errand.id, { amount: 1n * WON, payer: "0x00000000000000000000000000000000000000c3" as Address }); // verify-allow: R10 시험용 가짜 주소
      await svc.onChainLog(errand.id, "paid");
      expect((await errands.get(userId, errand.id)).status).toBe("running");
    });

    describe("진행 (연결 상태 읽기)", () => {
      async function placed() {
        const { errand, requestId } = await signed();
        const tx = chainPaid(errand.id);
        pouchi.approve(requestId, tx);
        await svc.complete(userId, errand.id, { result: { txHash: tx } });
        published.length = 0;
        return errand;
      }

      it("단계가 바뀌면 상태와 진행 카드가 그 자리에서 바뀐다, 같은 단계는 카드를 다시 보내지 않는다", async () => {
        const errand = await placed();
        connectors.status.mockResolvedValue({ substep: "delivering", nextStepAtMs: NOW + 120_000 });
        await svc.pollStatus(errand.id);
        expect((await errands.get(userId, errand.id)).substep).toBe("delivering");
        const live = published.filter((e) => e.type === "live_card");
        expect(live).toHaveLength(1);
        expect(live[0]?.type === "live_card" ? live[0].live.checks?.map((c) => c.state) : []).toEqual(["pass", "pass", "wait", "todo"]);
        await svc.pollStatus(errand.id);
        expect(published.filter((e) => e.type === "live_card")).toHaveLength(1);
        // 상세 화면 단계 글: 서버가 사건을 사람 말로 바꾼 것
        const detail = await errands.getDetail(userId, errand.id);
        const steps = cards.view(detail.errand, { detail: true, events: detail.events }).detail?.steps ?? [];
        expect(steps.map((s) => [s.label, s.state])).toEqual([
          ["쓸 돈 정함", "done"],
          ["9,500원 보냄", "done"],
          ["가게가 받음", "done"],
          ["만드는 중", "done"],
          ["배달 출발", "now"],
          ["도착", "todo"],
        ]);
      });

      it("도착(outcome done): external_done -> done, 끝 카드, 다녀옴 말풍선(영수증 링크), 평가", async () => {
        const errand = await placed();
        connectors.status.mockResolvedValue({ substep: "arrived", outcome: "done" });
        await svc.pollStatus(errand.id);
        expect((await errands.get(userId, errand.id)).status).toBe("done");
        expect(published).toEqual([
          { type: "live_card", live: expect.objectContaining({ state: "done", title: "점심 도착", doneText: "다녀옴" }) },
          { type: "result", errandId: errand.id, text: "도착했어용! 김밥 2줄, 어묵 받았어용.", receipt: true },
          expect.objectContaining({ type: "rating", say: "어땠어용?" }),
        ]);
      });

      it("가게 거절(outcome rejected): 취소 요청, 연결 취소(환불), 환불 확인 작업. 환불 영수증이 확인되면 cancelled와 말", async () => {
        const errand = await placed();
        connectors.status.mockResolvedValue({ outcome: "rejected" });
        await svc.pollStatus(errand.id);
        expect(await errands.get(userId, errand.id)).toMatchObject({ status: "waiting_external", substep: "cancel_requested" });
        expect(connectors.cancel).toHaveBeenCalledTimes(1);
        expect(jobs.enqueue).toHaveBeenCalledWith(JOB_REFUND_WATCH, expect.any(String), expect.objectContaining({ errandId: errand.id, reason: "shop_rejected" }), expect.any(Date));
        // 환불은 아직: 다시 확인 작업만 잡힌다
        await svc.watchRefund(errand.id, 0, "shop_rejected");
        expect((await errands.get(userId, errand.id)).status).toBe("waiting_external");
        // 서비스 정산 키가 환불했다 (체인 기록)
        const ref = errandRefToBytes32(errand.id);
        f.payments.set(ref, { ...(f.payments.get(ref) as RouterPayment), status: "refunded" });
        f.logs.push({ name: "ErrandRefunded", args: { errandRef: ref, payer: WALLET, amount: 9_500n * WON }, txHash: keccak256(toBytes("refund-" + errand.id)), logIndex: 1, blockNumber: 50n });
        await svc.watchRefund(errand.id, 1, "shop_rejected");
        expect((await errands.get(userId, errand.id)).status).toBe("cancelled");
        expect((await errands.getDetail(userId, errand.id)).refundReceipt).toMatchObject({ kind: "refund", amount: "+9,500원", toText: expect.stringContaining("내 지갑") });
        expect(published.at(-1)).toEqual({ type: "result", errandId: errand.id, text: "가게가 못 받는대용. 돈은 돌려받았어용", receipt: true });
        // 환불 로그가 또 와도 한 번
        await svc.onChainLog(errand.id, "refunded");
        expect((await errands.eventsOf(errand.id)).filter((e) => e.type === "refunded")).toHaveLength(1);
      });
    });

    it("결제 뒤 접수 실패: 돈이 나갔으니 환불 길 (cancel_requested, 연결 취소, 환불 확인 작업)", async () => {
      const { errand, requestId } = await signed();
      const tx = chainPaid(errand.id);
      pouchi.approve(requestId, tx);
      connectors.place.mockRejectedValue(new AppError("SERVICE_UNAVAILABLE", "가게 응답 없음"));
      await svc.complete(userId, errand.id, { result: { txHash: tx } });
      expect(await errands.get(userId, errand.id)).toMatchObject({ status: "waiting_external", substep: "cancel_requested" });
      expect(connectors.cancel).toHaveBeenCalledTimes(1);
      expect(jobs.enqueue).toHaveBeenCalledWith(JOB_REFUND_WATCH, expect.any(String), expect.objectContaining({ reason: "place_failed" }), expect.any(Date));
      // 접수 실패를 자동으로 다시 시도하지 않는다
      expect(connectors.place).toHaveBeenCalledTimes(1);
      expect((await errands.eventsOf(errand.id)).filter((e) => e.type === "paid")).toHaveLength(1);
    });

    it("접수 실패인데 연결이 환불을 받지 않으면 운영 알림만 남고 cancel_requested에 둔다 (서버가 돈을 보내지 않는다)", async () => {
      const { errand, requestId } = await signed();
      const tx = chainPaid(errand.id);
      pouchi.approve(requestId, tx);
      connectors.place.mockRejectedValue(new AppError("SERVICE_UNAVAILABLE", "x"));
      connectors.cancel.mockResolvedValue({ cancelled: false, reason: "too_late" });
      await svc.complete(userId, errand.id, { result: { txHash: tx } });
      expect((await errands.get(userId, errand.id)).substep).toBe("cancel_requested");
      expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining("환불을 받지 않는다"));
    });
  });

  describe("그만두기와 취소", () => {
    it("decline: 확인 카드에서 안 할래 -> cancelled. 달리는 중에는 거절", async () => {
      const { errand } = await draft();
      expect((await svc.decline(userId, errand.id)).errand.status).toBe("cancelled");
      const other = await draft();
      const step = asSign(await svc.confirm(userId, other.errand.id, { consentToken: other.card.consentToken ?? "" }));
      expect(step.sign.mode).toBe("request");
      await expect(svc.decline(userId, other.errand.id)).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("cancel/prepare는 결제된 뒤에만, 취소 토큰으로 취소하면 환불을 기다린다 (같은 토큰 두 번은 거절)", async () => {
      const { errand, card } = await draft();
      await expect(svc.cancelPrepare(userId, errand.id)).rejects.toMatchObject({ code: "VALIDATION" });
      const step = asSign(await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" }));
      const tx = chainPaid(errand.id);
      pouchi.approve(step.sign.mode === "request" ? step.sign.requestId : "", tx);
      await svc.complete(userId, errand.id, { result: { txHash: tx } });
      const { card: cancelCard } = await svc.cancelPrepare(userId, errand.id);
      expect(cancelCard).toMatchObject({ action: "cancel", title: "주문을 취소할까요?" });
      const res = await svc.cancel(userId, errand.id, { consentToken: cancelCard.consentToken ?? "" });
      expect(res.errand.status).toBe("waiting_external");
      expect(connectors.cancel).toHaveBeenCalledTimes(1);
      await expect(svc.cancel(userId, errand.id, { consentToken: cancelCard.consentToken ?? "" })).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("취소가 늦으면(too_late) 상태를 바꾸지 않고 거절", async () => {
      const { errand, card } = await draft();
      const step = asSign(await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" }));
      const tx = chainPaid(errand.id);
      pouchi.approve(step.sign.mode === "request" ? step.sign.requestId : "", tx);
      await svc.complete(userId, errand.id, { result: { txHash: tx } });
      const { card: cancelCard } = await svc.cancelPrepare(userId, errand.id);
      connectors.cancel.mockResolvedValue({ cancelled: false, reason: "too_late" });
      await expect(svc.cancel(userId, errand.id, { consentToken: cancelCard.consentToken ?? "" })).rejects.toMatchObject({ code: "VALIDATION" });
      expect((await errands.get(userId, errand.id)).substep).toBe("accepted");
    });

    it("resume: 막힌 심부름은 새 확인 카드, 막히지 않은 것은 거절", async () => {
      f.balance = 1n;
      const { errand, card } = await draft();
      await svc.confirm(userId, errand.id, { consentToken: card.consentToken ?? "" });
      const res = await svc.resume(userId, errand.id);
      expect(res.card.consentToken).toBeDefined();
      expect((await errands.get(userId, errand.id)).status).toBe("awaiting_confirm");
      await expect(svc.resume(userId, errand.id)).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("wallet.funded: 잔액 부족으로 막힌 심부름 중 이제 낼 수 있는 것만 새 카드 (용이 말 + 카드), 두 번 와도 한 번", async () => {
      f.balance = 1n;
      const fundUser = await insertUser(t.db);
      const { errand, card } = await svc.draft({ userId: fundUser, kind: "order", serviceId: SERVICE, quote: QUOTE });
      await svc.confirm(fundUser, errand.id, { consentToken: card.consentToken ?? "" });
      published.length = 0; // 막힘 카드(대화 기록용)는 센 대상이 아니다
      await svc.onWalletFunded({ userId: fundUser, balance: 5_000n * WON });
      expect(published).toEqual([]);
      await svc.onWalletFunded({ userId: fundUser, balance: 12_000n * WON });
      await svc.onWalletFunded({ userId: fundUser, balance: 12_000n * WON });
      expect(published.map((e) => e.type)).toEqual(["say", "confirm_card"]);
      expect(published[0]).toMatchObject({ text: "채웠어용! 이어서 다녀올까용?" });
    });
  });

  describe("HTTP 경로 (스키마 왕복)", () => {
    it("confirm과 complete 경로가 정의대로 응답하고, 세션이 없으면 401", async () => {
      const app = await startApp({
        controllers: [ErrandActionsController],
        providers: [{ provide: ErrandActionsService, useValue: svc }],
        imports: [fakeSessionModule({ tok: authUser(userId, WALLET) })],
      });
      try {
        const { errand, card } = await draft();
        expect((await app.call("POST", "/errands/" + errand.id + "/confirm", { body: { consentToken: card.consentToken } })).status).toBe(401);
        const res = await callRoute(app, API_ROUTES.errandsConfirm, { token: "tok", params: { id: errand.id }, body: { consentToken: card.consentToken } });
        expect(res.data.next).toBe("sign");
        const tx = chainPaid(errand.id);
        pouchi.approve((await errands.get(userId, errand.id)).signRequestId ?? "", tx);
        const done = await callRoute(app, API_ROUTES.errandsConfirmComplete, { token: "tok", params: { id: errand.id }, body: { result: { txHash: tx } } });
        expect(done.data).toMatchObject({ errand: { status: "waiting_external" } });
        const bad = await app.call("POST", "/errands/" + errand.id + "/confirm", { token: "tok", body: { consentToken: "x" } });
        expect(bad.status).toBe(409);
      } finally {
        await app.close();
      }
    });
  });
});
