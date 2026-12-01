import type { Address, ServiceId } from "@yongi/shared";
import { decodeFunctionData, encodeErrorResult, keccak256, toBytes } from "viem";
import type { Hex } from "viem";
import { beforeEach, describe, expect, it } from "vitest";
import { errandRefToBytes32 } from "../../common/errand-ref";
import { uuidv7 } from "../../common/ids";
import { ERRAND_ROUTER_ABI } from "../chain/abi";
import type { ChainReader, RouterLog, RouterPayment, SimulateResult } from "../chain/chain-reader";
import { onchainServiceId } from "../chain/chain-reader";
import { decodeChainError } from "../chain/decode-chain-error";
import { MockPouchiAdapter } from "../pouchi/mock-pouchi.adapter";
import { PaymentService } from "./payment.service";
import type { JudgeInput } from "./payment.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const OTHER_WALLET = "0x00000000000000000000000000000000000000c3" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const PAYEE = "0x00000000000000000000000000000000000000d4" as Address;
const SERVICE: ServiceId = "order-mock";
const WON = 10n ** 18n;
const QUOTE = keccak256(toBytes("quote-1"));
const TX = keccak256(toBytes("tx-1"));

type Fake = {
  balance: bigint;
  simulateResult: SimulateResult;
  simulateCalls: Array<{ calls: unknown; from: Address }>;
  payments: Map<Hex, RouterPayment>;
  logs: Map<string, RouterLog>;
  receiptStatus: "success" | "reverted" | null;
  chain: ChainReader;
};

function fakeChain(): Fake {
  const f: Fake = {
    balance: 100_000n * WON,
    simulateResult: { ok: true },
    simulateCalls: [],
    payments: new Map(),
    logs: new Map(),
    receiptStatus: "success",
    chain: undefined as unknown as ChainReader,
  };
  const chain = {
    routerAddress: () => ROUTER,
    balance: async () => f.balance,
    simulate: async (calls: unknown, from: Address) => {
      f.simulateCalls.push({ calls, from });
      return f.simulateResult;
    },
    latestBlock: async () => ({ number: 99n, timestampMs: 0 }),
    blockTimestampMs: async () => 1_800_000_000_000,
    receipt: async () => (f.receiptStatus === null ? null : { status: f.receiptStatus }),
    router: {
      payment: async (ref: Hex): Promise<RouterPayment> =>
        f.payments.get(ref) ?? { payer: WALLET, serviceId: "0x" + "00".repeat(32) as Hex, payee: PAYEE, amount: 0n, paidAtMs: 0, status: "none", quoteHash: "0x" + "00".repeat(32) as Hex },
      logs: async (range: { errandRef?: Hex; names?: readonly string[] }) =>
        [...f.logs.values()].filter((l) => l.args["errandRef"] === range.errandRef && (range.names === undefined || range.names.includes(l.name))),
    },
  };
  f.chain = chain as unknown as ChainReader;
  return f;
}

describe("PaymentService", () => {
  let f: Fake;
  let pouchi: MockPouchiAdapter;
  let svc: PaymentService;
  let errandId: string;
  let ref: Hex;
  let input: JudgeInput;
  const clock = { nowMs: () => 1_800_000_000_000 };

  beforeEach(() => {
    f = fakeChain();
    pouchi = new MockPouchiAdapter(clock);
    svc = new PaymentService(f.chain, pouchi);
    errandId = uuidv7();
    ref = errandRefToBytes32(errandId);
    input = { wallet: WALLET, errandRef: ref, serviceId: SERVICE, amountAokrw: 9_000n * WON, quoteHash: QUOTE };
  });

  const paid = (over: Partial<RouterPayment> = {}): void => {
    f.payments.set(ref, { payer: WALLET, serviceId: onchainServiceId(SERVICE), payee: PAYEE, amount: 9_000n * WON, paidAtMs: 1_800_000_000_000, status: "paid", quoteHash: QUOTE, ...over });
    f.logs.set("paid", { name: "ErrandPaid", args: { errandRef: ref }, txHash: TX, logIndex: 3, blockNumber: 42n });
  };

  describe("preflight", () => {
    it("잔액이 모자라면 CHAIN_INSUFFICIENT_FUNDS와 사실 줄, dry run은 하지 않는다", async () => {
      f.balance = 5_000n * WON;
      const r = await svc.preflight(input);
      expect(r).toMatchObject({ ok: false, code: "CHAIN_INSUFFICIENT_FUNDS" });
      if (!r.ok) expect(r.facts.map((x) => x.value)).toEqual(["5,000원", "9,000원"]);
      expect(f.simulateCalls).toHaveLength(0);
    });

    it("통과하면 ok. dry run은 사용자 지갑이 보내는 pay(서비스 id, errandRef, quoteHash), value = 금액", async () => {
      expect(await svc.preflight(input)).toEqual({ ok: true });
      const call = f.simulateCalls[0];
      expect(call?.from).toBe(WALLET);
      const [only] = call?.calls as Array<{ to: Address; data: Hex; value: bigint }>;
      expect(only?.to).toBe(ROUTER);
      expect(only?.value).toBe(9_000n * WON);
      const decoded = decodeFunctionData({ abi: ERRAND_ROUTER_ABI, data: only?.data as Hex });
      expect(decoded.functionName).toBe("pay");
      expect(decoded.args).toEqual([onchainServiceId(SERVICE), ref, QUOTE]);
    });

    const SVC = onchainServiceId(SERVICE);
    const cases: Array<{ name: string; args?: readonly unknown[] | ((ref: Hex) => readonly unknown[]); code: string; factLabels: string[] }> = [
      { name: "ExceededServicePerTx", args: [5_000n * WON, 9_000n * WON], code: "CHAIN_SERVICE_PER_TX", factLabels: ["한 번에 쓸 수 있는 돈", "이번 금액"] },
      { name: "ExceededServicePeriodLimit", args: [10_000n * WON, 12_000n * WON, 1_800_086_400n], code: "CHAIN_SERVICE_PERIOD_LIMIT", factLabels: ["쓸 수 있는 돈", "이번 결제 뒤 합계", "다시 채워지는 때"] },
      { name: "ServiceDisabled", args: [SVC], code: "CHAIN_SERVICE_DISABLED", factLabels: [] },
      { name: "ServiceExpired", args: [SVC, 1_800_000_000n], code: "CHAIN_SERVICE_EXPIRED", factLabels: ["끝난 때"] },
      { name: "WalletPaused", code: "CHAIN_PAUSED", factLabels: [] },
      { name: "NotEnrolled", code: "CHAIN_NOT_ENROLLED", factLabels: [] },
      { name: "ServiceInactive", args: [SVC], code: "SERVICE_UNAVAILABLE", factLabels: [] },
      { name: "ErrandExists", args: (r) => [r], code: "CHAIN_DUPLICATE_ERRAND", factLabels: [] },
    ];
    it.each(cases)("dry run 되돌림 $name -> $code", async ({ name, args, code, factLabels }) => {
      const resolved = typeof args === "function" ? args(ref) : args;
      const data = encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: name as never, args: resolved as never } as never);
      f.simulateResult = { ok: false, error: decodeChainError(data) };
      const r = await svc.preflight(input);
      expect(r).toMatchObject({ ok: false, code });
      if (!r.ok) expect(r.facts.map((x) => x.label)).toEqual(factLabels);
    });

    it("풀 수 없는 되돌림은 INTERNAL (이유를 지어내지 않는다)", async () => {
      f.simulateResult = { ok: false, error: decodeChainError("0xdeadbeef") };
      expect(await svc.preflight(input)).toMatchObject({ ok: false, code: "INTERNAL", facts: [] });
    });
  });

  describe("buildPaySign", () => {
    const sign = { ...({} as object), title: "강남 화로 결제", payeeLabel: "강남 화로", what: "예약 보증금" };

    it("파우치 서명 요청을 만들고 요약 줄(받는 곳, 무엇, 금액)을 준다", async () => {
      const step = await svc.buildPaySign({ ...input, ...sign });
      expect(step.sign).toMatchObject({ mode: "request", title: "강남 화로 결제" });
      expect(step.summary).toEqual([
        { label: "받는 곳", value: "강남 화로" },
        { label: "무엇", value: "예약 보증금" },
        { label: "금액", value: "9,000원", tone: "strong", divider: true },
      ]);
      const [req] = pouchi.list();
      expect(req).toMatchObject({ to: ROUTER, value: 9_000n * WON, idempotencyKey: ref });
      expect(decodeFunctionData({ abi: ERRAND_ROUTER_ABI, data: req?.data as Hex }).functionName).toBe("pay");
    });

    it("같은 errandRef로 다시 만들어도 서명 요청은 하나 (새 결제 0건)", async () => {
      const a = await svc.buildPaySign({ ...input, ...sign });
      const b = await svc.buildPaySign({ ...input, ...sign });
      expect(a.sign).toEqual(b.sign);
      expect(pouchi.list()).toHaveLength(1);
    });
  });

  describe("judge (체인이 기준)", () => {
    it("성공: 결제 기록, ErrandPaid 로그, 성공한 영수증이 카드 값과 같을 때만", async () => {
      paid();
      expect(await svc.judge(input)).toEqual({ outcome: "confirmed", txHash: TX, logIndex: 3, blockNumber: 42n, paidAtMs: 1_800_000_000_000 });
    });

    it("모름: 체인에 결제가 없으면, 승인했다고 앱이 말해도 모름 (앱 말은 증거가 아니다)", async () => {
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      pouchi.approve(requestId, TX);
      expect(await svc.judge({ ...input, requestId, txHash: TX })).toEqual({ outcome: "unknown" });
      expect(await svc.judge({ ...input, resultHandle: pouchi.resultHandleFor(requestId) })).toEqual({ outcome: "unknown" });
    });

    it("다른 해시로 complete: 남의 결제 해시를 내밀어도 이 심부름은 인정되지 않는다", async () => {
      const other = errandRefToBytes32(uuidv7());
      f.payments.set(other, { payer: WALLET, serviceId: onchainServiceId(SERVICE), payee: PAYEE, amount: 9_000n * WON, paidAtMs: 1, status: "paid", quoteHash: QUOTE });
      f.logs.set("other", { name: "ErrandPaid", args: { errandRef: other }, txHash: TX, logIndex: 0, blockNumber: 1n });
      expect(await svc.judge({ ...input, txHash: TX })).toEqual({ outcome: "unknown" });
    });

    it("실패: 서명 요청이 거절되면 POUCHI_USER_CANCELLED", async () => {
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      pouchi.reject(requestId);
      expect(await svc.judge({ ...input, requestId })).toMatchObject({ outcome: "failed", code: "POUCHI_USER_CANCELLED" });
    });

    it("기한이 지난 요청에 체인 기록도 없으면 실패가 아니라 모름 (서버가 로그를 더 찾는다)", async () => {
      const clockNow = { now: 1_800_000_000_000, nowMs() { return this.now; } };
      const p = new MockPouchiAdapter(clockNow);
      const s = new PaymentService(f.chain, p);
      const { requestId, expiresAtMs } = await p.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      clockNow.now = expiresAtMs + 1;
      expect(await s.judge({ ...input, requestId })).toEqual({ outcome: "unknown" });
    });

    it("체인 기록이 카드와 다르면 인정하지 않는다 (금액, 서비스, 결제자, quoteHash)", async () => {
      for (const over of [{ amount: 9_001n * WON }, { payer: OTHER_WALLET }, { quoteHash: keccak256(toBytes("other")) }, { serviceId: onchainServiceId("reservation-mock") }]) {
        paid(over);
        expect(await svc.judge(input), JSON.stringify(Object.keys(over))).toMatchObject({ outcome: "failed", code: "INTERNAL" });
      }
    });

    it("결제 기록은 있는데 로그나 영수증을 못 찾으면 모름, 영수증이 실패면 실패", async () => {
      paid();
      f.logs.clear();
      expect(await svc.judge(input)).toEqual({ outcome: "unknown" });
      paid();
      f.receiptStatus = null;
      expect(await svc.judge(input)).toEqual({ outcome: "unknown" });
      f.receiptStatus = "reverted";
      expect(await svc.judge(input)).toMatchObject({ outcome: "failed", code: "INTERNAL" });
    });

    it("같은 판정을 몇 번 해도 같고 새 서명 요청을 만들지 않는다", async () => {
      paid();
      const first = await svc.judge(input);
      expect(await svc.judge(input)).toEqual(first);
      expect(pouchi.list()).toHaveLength(0);
    });

    it("환불된 결제도 결제는 있었으므로 판정은 성공", async () => {
      paid({ status: "refunded" });
      expect(await svc.judge(input)).toMatchObject({ outcome: "confirmed" });
    });
  });

  describe("judgeRefund", () => {
    it("환불이 아직이면 모름, 환불됨이면 로그와 금액, 블록 시각", async () => {
      paid();
      expect(await svc.judgeRefund(ref)).toEqual({ outcome: "unknown" });
      paid({ status: "refunded" });
      f.logs.set("refund", { name: "ErrandRefunded", args: { errandRef: ref }, txHash: keccak256(toBytes("tx-r")), logIndex: 0, blockNumber: 50n });
      expect(await svc.judgeRefund(ref)).toEqual({
        outcome: "confirmed",
        txHash: keccak256(toBytes("tx-r")),
        logIndex: 0,
        blockNumber: 50n,
        amountAokrw: 9_000n * WON,
        atMs: 1_800_000_000_000,
      });
    });
  });

  describe("toReceipt", () => {
    it("결제 영수증 글을 서버가 다 만든다 (짧은 주소, 시간, 탐색기 주소)", () => {
      const r = svc.toReceipt({ kind: "pay", title: "강남 화로 보증금", amountAokrw: 20_000n * WON, wallet: WALLET, payeeLabel: "강남 화로", txHash: TX, atMs: 1_800_000_000_000 });
      expect(r).toMatchObject({ kind: "pay", amount: "20,000원", title: "강남 화로 보증금", fromText: "내 지갑 0x0000…00b2", toText: "강남 화로" });
      expect(r.txHashShort).toMatch(/^0x[0-9a-f]{4}…[0-9a-f]{4}$/);
      expect(r.explorerUrl).toContain("/tx/" + TX);
      expect(r.atText.length).toBeGreaterThan(0);
      expect(r.proofs.length).toBeGreaterThan(0);
    });

    it("환불 영수증은 금액 앞에 +, 받는 곳이 내 지갑", () => {
      const r = svc.toReceipt({ kind: "refund", title: "강남 화로", amountAokrw: 20_000n * WON, wallet: WALLET, payeeLabel: "강남 화로", txHash: TX, atMs: 1_800_000_000_000 });
      expect(r).toMatchObject({ kind: "refund", amount: "+20,000원", fromText: "강남 화로", toText: "내 지갑 0x0000…00b2" });
    });
  });
});
