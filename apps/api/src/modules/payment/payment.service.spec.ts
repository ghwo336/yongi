import { errandRefToBytes32, onchainServiceId } from "@yongi/shared";
import type { Address, ServiceId } from "@yongi/shared";
import { decodeFunctionData, encodeAbiParameters, encodeErrorResult, encodeEventTopics, keccak256, parseAbi, toBytes } from "viem";
import type { Hex } from "viem";
import { Logger } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uuidv7 } from "../../common/ids";
import { ERRAND_ROUTER_ABI, PCL_ERRORS_ABI } from "../chain/abi";
import type { ChainReader, RouterLog, RouterPayment, SimulateResult } from "../chain/chain-reader";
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
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ENTRY_POINT = "0x00000000000000000000000000000000000000e7" as Address;
const ENTRY_POINT_ABI = parseAbi(["event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)"]);

function userOpLog(sender: Address, success: boolean) {
  return {
    address: ENTRY_POINT,
    topics: encodeEventTopics({ abi: ENTRY_POINT_ABI, eventName: "UserOperationEvent", args: { userOpHash: keccak256(toBytes("op")), sender, paymaster: PAYEE } }),
    data: encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, success, 1n, 1n]),
  };
}

type Fake = {
  balance: bigint;
  simulateResult: SimulateResult;
  simulateCalls: Array<{ calls: unknown; from: Address }>;
  payments: Map<Hex, RouterPayment>;
  logs: Map<string, RouterLog>;
  receiptStatus: "success" | "reverted" | null;
  userOp: "ok" | "failed" | "none" | "other-wallet";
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
    userOp: "ok",
    chain: undefined as unknown as ChainReader,
  };
  const chain = {
    routerAddress: () => ROUTER,
    routerFromBlock: () => 10n,
    entryPointAddress: () => ENTRY_POINT,
    balance: async () => f.balance,
    simulate: async (calls: unknown, from: Address) => {
      f.simulateCalls.push({ calls, from });
      return f.simulateResult;
    },
    latestBlock: async () => ({ number: 99n, timestampMs: 0 }),
    blockTimestampMs: async () => 1_800_000_000_000,
    receipt: async () =>
      f.receiptStatus === null
        ? null
        : {
            status: f.receiptStatus,
            logs:
              f.userOp === "none"
                ? []
                : [userOpLog(f.userOp === "other-wallet" ? OTHER_WALLET : WALLET, f.userOp !== "failed")],
          },
    router: {
      serviceStatus: async () => ({ active: true, enabled: true, perTxCap: 0n, periodLimit: 100_000n * WON, windowSec: 604800, expiresAtMs: 0, used: 96_500n * WON, resetAtMs: 0 }),
      payment: async (ref: Hex): Promise<RouterPayment> =>
        f.payments.get(ref) ?? { payer: WALLET, serviceId: "0x" + "00".repeat(32) as Hex, payee: PAYEE, amount: 0n, paidAtMs: 0, status: "none", quoteHash: "0x" + "00".repeat(32) as Hex },
      txLogs: async (tx: Hex) => [...f.logs.values()].filter((l) => l.txHash === tx),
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
    f.logs.set("paid", { name: "ErrandPaid", args: { errandRef: ref, payer: WALLET, serviceId: onchainServiceId(SERVICE), payee: PAYEE, amount: 9_000n * WON, quoteHash: QUOTE }, txHash: TX, logIndex: 3, blockNumber: 42n });
  };

  describe("로그 찾기 (범위 상한)", () => {
    const CAP = 2_000n;
    /** 체인 호출을 가로채 범위가 상한을 넘으면 던진다 (RPC 범위 제한). */
    function capped(latest: bigint) {
      const ranges: Array<[bigint, bigint]> = [];
      const txLogs = vi.fn(async (tx: Hex) => [...f.logs.values()].filter((l) => l.txHash === tx));
      const inner = f.chain as unknown as { router: { logs: (r: { fromBlock: bigint; toBlock: bigint; errandRef?: Hex; names?: readonly string[] }) => Promise<RouterLog[]> } };
      const chain = {
        ...(f.chain as object),
        latestBlock: async () => ({ number: latest, timestampMs: 0 }),
        router: {
          ...(f.chain as unknown as { router: object }).router,
          txLogs,
          logs: async (r: { fromBlock: bigint; toBlock: bigint; errandRef?: Hex; names?: readonly string[] }) => {
            if (r.toBlock - r.fromBlock + 1n > CAP) throw new Error("범위가 너무 넓다");
            ranges.push([r.fromBlock, r.toBlock]);
            return (await inner.router.logs(r)).filter((l) => l.blockNumber >= r.fromBlock && l.blockNumber <= r.toBlock);
          },
        },
      } as unknown as ChainReader;
      return { chain, ranges, txLogs };
    }

    it("거래 해시를 모르면 최신 쪽부터 상한 크기의 창으로 거꾸로 찾는다 (배포 블록부터 한 번에 훑지 않는다)", async () => {
      paid();
      const log = f.logs.get("paid");
      if (log === undefined) throw new Error();
      f.logs.set("paid", { ...log, blockNumber: 7_500n });
      const c = capped(10_000n);
      const s = new PaymentService(c.chain, pouchi);
      expect(await s.judge(input)).toMatchObject({ outcome: "confirmed", blockNumber: 7_500n });
      expect(c.ranges.length).toBeGreaterThan(1);
      for (const [from, to] of c.ranges) expect(to - from + 1n).toBeLessThanOrEqual(CAP);
      expect(c.ranges[0]?.[1]).toBe(10_000n);
    });

    it("파우치가 승인한 거래 해시를 알면 그 거래의 영수증에서 찾는다 (범위를 읽지 않는다). 앱이 준 해시도 찾는 길일 뿐이라 결제 기록과 맞춰 본다", async () => {
      paid();
      const c = capped(1_000_000n);
      const s = new PaymentService(c.chain, pouchi);
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      pouchi.approve(requestId, TX);
      expect(await s.judge({ ...input, requestId })).toMatchObject({ outcome: "confirmed", txHash: TX });
      expect(c.ranges).toHaveLength(0);
      expect(c.txLogs).toHaveBeenCalledWith(TX.toLowerCase());
      // 앱 힌트만 있어도 범위를 읽지 않는다. 결제 기록이 다르면 힌트를 믿지 않는다
      const hinted = capped(1_000_000n);
      expect(await new PaymentService(hinted.chain, pouchi).judge({ ...input, txHash: TX })).toMatchObject({ outcome: "confirmed" });
      expect(hinted.ranges).toHaveLength(0);
      paid({ amount: 1n });
      expect(await new PaymentService(capped(1_000_000n).chain, pouchi).judge({ ...input, txHash: TX })).toEqual({ outcome: "unknown" });
    });

    it("새 서명 요청의 키(errandRef:r1)도 이 심부름의 요청으로 본다, 다른 심부름의 키는 아니다", async () => {
      paid();
      const a = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref + ":r1", title: "t" });
      pouchi.approve(a.requestId, TX);
      expect(await svc.judge({ ...input, requestId: a.requestId })).toMatchObject({ outcome: "confirmed" });
      const other = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref + "ab", title: "t" });
      pouchi.approve(other.requestId, TX);
      expect(await svc.judge({ ...input, requestId: other.requestId })).toEqual({ outcome: "unknown" });
    });
  });

  describe("preflight", () => {
    it("잔액이 모자라면 CHAIN_INSUFFICIENT_FUNDS와 사실 줄, dry run은 하지 않는다", async () => {
      f.balance = 5_000n * WON;
      const r = await svc.preflight(input);
      expect(r).toMatchObject({ ok: false, code: "CHAIN_INSUFFICIENT_FUNDS", balanceAokrw: 5_000n * WON });
      if (!r.ok) expect(r.balanceAokrw).toBe(5_000n * WON);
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
    const cases: Array<{ name: string; args?: readonly unknown[] | ((ref: Hex) => readonly unknown[]); code: string; argNames: string[] }> = [
      { name: "ExceededServicePerTx", args: [5_000n * WON, 9_000n * WON], code: "CHAIN_SERVICE_PER_TX", argNames: ["perTxCap", "amount"] },
      { name: "ExceededServicePeriodLimit", args: [10_000n * WON, 12_000n * WON, 1_800_086_400n], code: "CHAIN_SERVICE_PERIOD_LIMIT", argNames: ["periodLimit", "wouldBeUsed", "resetAt"] },
      { name: "ServiceDisabled", args: [SVC], code: "CHAIN_SERVICE_DISABLED", argNames: ["serviceId"] },
      { name: "ServiceExpired", args: [SVC, 1_800_000_000n], code: "CHAIN_SERVICE_EXPIRED", argNames: ["serviceId", "expiresAt"] },
      { name: "WalletPaused", code: "CHAIN_PAUSED", argNames: [] },
      { name: "NotEnrolled", code: "CHAIN_NOT_ENROLLED", argNames: [] },
      { name: "ServiceInactive", args: [SVC], code: "SERVICE_UNAVAILABLE", argNames: ["serviceId"] },
      { name: "ErrandExists", args: (r) => [r], code: "CHAIN_DUPLICATE_ERRAND", argNames: ["errandRef"] },
    ];
    it.each(cases)("dry run 되돌림 $name -> $code", async ({ name, args, code, argNames }) => {
      const resolved = typeof args === "function" ? args(ref) : args;
      const data = encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: name as never, args: resolved as never } as never);
      f.simulateResult = { ok: false, error: decodeChainError(data) };
      const r = await svc.preflight(input);
      expect(r).toMatchObject({ ok: false, code });
      if (!r.ok) expect(Object.keys(r.chainArgs ?? {})).toEqual(argNames);
    });

    it("기간 한도 초과: 지금까지 쓴 돈은 serviceStatus.used에서 읽는다 (wouldBeUsed에서 계산하지 않는다)", async () => {
      const data = encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ExceededServicePeriodLimit", args: [100_000n * WON, 777_000n * WON, 0n] });
      f.simulateResult = { ok: false, error: decodeChainError(data) };
      const r = await svc.preflight(input);
      expect(r).toMatchObject({ ok: false, code: "CHAIN_SERVICE_PERIOD_LIMIT", blockedContext: { usedAokrw: 96_500n * WON, periodLimitAokrw: 100_000n * WON } });
    });

    it("한 번에 쓸 돈 초과와 잔액 부족도 읽은 값을 blockedContext로 준다", async () => {
      const data = encodeErrorResult({ abi: PCL_ERRORS_ABI, errorName: "ExceededAgentTransferLimit", args: [50_000n * WON, 62_000n * WON] });
      f.simulateResult = { ok: false, error: decodeChainError(data) };
      expect(await svc.preflight(input)).toMatchObject({ code: "CHAIN_PER_TX_LIMIT", blockedContext: { perTxLimitAokrw: 50_000n * WON } });
      f.balance = 1n;
      expect(await svc.preflight(input)).toMatchObject({ code: "CHAIN_INSUFFICIENT_FUNDS", blockedContext: { balanceAokrw: 1n } });
    });

    it("풀 수 없는 되돌림은 INTERNAL (이유를 지어내지 않는다)", async () => {
      f.simulateResult = { ok: false, error: decodeChainError("0xdeadbeef") };
      expect(await svc.preflight(input)).toMatchObject({ ok: false, code: "INTERNAL", chainArgs: {} });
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
      expect(req).toMatchObject({ to: ROUTER, value: 9_000n * WON, idempotencyKey: expect.stringMatching(new RegExp("^" + ref + ":[0-9a-f]{8}$")) });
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
    const alerts = () => vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);

    it("성공: 결제 기록, ErrandPaid 로그 인자, 성공한 영수증, 이 지갑의 성공한 UserOperationEvent가 카드 값과 같을 때만", async () => {
      paid();
      expect(await svc.judge(input)).toEqual({ outcome: "confirmed", txHash: TX, logIndex: 3, blockNumber: 42n, paidAtMs: 1_800_000_000_000, payee: PAYEE, checked: { permission: true } });
      expect(svc.proofsOf({ checked: { permission: true } }, "예약 서비스")).toEqual([{ kind: "permission", serviceLabel: "예약 서비스" }]);
    });

    it("길 NA: 파우치 요청이 approved이고 해시가 같을 때만 성공, 해시가 다르면 풀지 않고 운영 알림", async () => {
      const log = alerts();
      paid();
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      expect(await svc.judge({ ...input, requestId })).toEqual({ outcome: "unknown" });
      pouchi.approve(requestId, keccak256(toBytes("other-hash")));
      expect(await svc.judge({ ...input, requestId })).toEqual({ outcome: "unknown" });
      expect(log.mock.calls.some((c) => String(c[0]).includes("운영 알림"))).toBe(true);
      pouchi.approve(requestId, TX);
      expect(await svc.judge({ ...input, requestId })).toMatchObject({ outcome: "confirmed", txHash: TX });
      expect(await svc.judge({ ...input, resultHandle: pouchi.resultHandleFor(requestId) })).toMatchObject({ outcome: "confirmed" });
      log.mockRestore();
    });

    it("체인에 결제가 없으면 모름 (앱이 승인했다고 말해도, 다른 심부름의 해시를 내밀어도)", async () => {
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      pouchi.approve(requestId, TX);
      expect(await svc.judge({ ...input, requestId, txHash: TX })).toEqual({ outcome: "unknown" });
      const other = errandRefToBytes32(uuidv7());
      f.payments.set(other, { payer: WALLET, serviceId: onchainServiceId(SERVICE), payee: PAYEE, amount: 9_000n * WON, paidAtMs: 1, status: "paid", quoteHash: QUOTE });
      f.logs.set("other", { name: "ErrandPaid", args: { errandRef: other }, txHash: TX, logIndex: 0, blockNumber: 1n });
      expect(await svc.judge({ ...input, txHash: TX })).toEqual({ outcome: "unknown" });
    });

    it("파우치 거절은 체인에 결제가 없을 때만 POUCHI_USER_CANCELLED, 체인에 결제가 있으면 거절 말을 믿지 않고 풀지 않은 채 운영 알림", async () => {
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      pouchi.reject(requestId);
      expect(await svc.judge({ ...input, requestId })).toMatchObject({ outcome: "failed", code: "POUCHI_USER_CANCELLED" });
      paid();
      const log = alerts();
      expect(await svc.judge({ ...input, requestId })).toEqual({ outcome: "unknown" });
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0]?.[0])).toContain("운영 알림");
      log.mockRestore();
    });

    it("체인에 결제가 있는데 파우치 요청이 아직 pending이어도 풀지 않고 운영 알림 (승인 상태가 아니다)", async () => {
      const log = alerts();
      paid();
      const { requestId } = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      expect(await svc.judge({ ...input, requestId })).toEqual({ outcome: "unknown" });
      expect(log).toHaveBeenCalledTimes(1);
      log.mockRestore();
    });

    it("앱이 보낸 요청 id, 핸들이 이 심부름의 것이 아니면 쓰지 않는다: 남의 거절 요청으로 심부름을 실패시키지 않는다", async () => {
      const own = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      const foreign = await pouchi.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: "errand-of-someone-else", title: "t" });
      pouchi.reject(foreign.requestId);
      // 체인에 결제 없음, 내 요청은 pending: 남의 거절 핸들이어도 실패가 아니다
      expect(await svc.judge({ ...input, requestId: foreign.requestId })).toEqual({ outcome: "unknown" });
      expect(await svc.judge({ ...input, resultHandle: pouchi.resultHandleFor(foreign.requestId) })).toEqual({ outcome: "unknown" });
      expect(await svc.judge({ ...input, requestId: own.requestId })).toEqual({ outcome: "unknown" });
      // 체인에 결제가 있으면 남의 요청은 승인이어도 인정하지 않고 알림
      const log = alerts();
      pouchi.approve(foreign.requestId, TX);
      paid();
      expect(await svc.judge({ ...input, requestId: foreign.requestId })).toEqual({ outcome: "unknown" });
      expect(String(log.mock.calls.at(-1)?.[0])).toContain("이 심부름의 것이 아니다");
      pouchi.approve(own.requestId, TX);
      expect(await svc.judge({ ...input, requestId: own.requestId })).toMatchObject({ outcome: "confirmed" });
      log.mockRestore();
    });

    it("기한이 지난 요청에 체인 기록도 없으면 실패 (서명 중으로 영원히 남지 않게, 사람이 다시 누르면 새 요청)", async () => {
      const clockNow = { now: 1_800_000_000_000, nowMs() { return this.now; } };
      const p = new MockPouchiAdapter(clockNow);
      const s = new PaymentService(f.chain, p);
      const { requestId, expiresAtMs } = await p.createSignRequest({ to: ROUTER, value: 1n, data: "0x", idempotencyKey: ref, title: "t" });
      clockNow.now = expiresAtMs + 1;
      expect(await s.judge({ ...input, requestId })).toMatchObject({ outcome: "failed", code: "POUCHI_USER_CANCELLED" });
    });

    it("체인 기록이 카드와 다르면 실패로 쓰지 않고 풀지 않은 채 운영 알림 (금액, 서비스, 결제자, quoteHash)", async () => {
      const log = alerts();
      for (const over of [{ amount: 9_001n * WON }, { payer: OTHER_WALLET }, { quoteHash: keccak256(toBytes("other")) }, { serviceId: onchainServiceId("reservation-mock") }]) {
        log.mockClear();
        paid(over);
        expect(await svc.judge(input), JSON.stringify(Object.keys(over))).toEqual({ outcome: "unknown" });
        expect(log).toHaveBeenCalledTimes(1);
      }
      log.mockRestore();
    });

    it("ErrandPaid 로그 인자가 카드와 다르면 (기록은 같아도) 풀지 않고 알림", async () => {
      const log = alerts();
      paid();
      const l = f.logs.get("paid");
      if (l) l.args = { ...l.args, amount: 1n };
      expect(await svc.judge(input)).toEqual({ outcome: "unknown" });
      expect(log).toHaveBeenCalled();
      log.mockRestore();
    });

    it("결제 기록은 있는데 로그나 영수증이 아직 없으면 모름 (알림 없음)", async () => {
      paid();
      f.logs.clear();
      expect(await svc.judge(input)).toEqual({ outcome: "unknown" });
      paid();
      f.receiptStatus = null;
      expect(await svc.judge(input)).toEqual({ outcome: "unknown" });
    });

    it("영수증이 실패이거나 UserOperationEvent가 없음, 실패함, 다른 지갑의 것이면 성공으로 쓰지 않고 알림", async () => {
      const log = alerts();
      paid();
      f.receiptStatus = "reverted";
      expect(await svc.judge(input)).toEqual({ outcome: "unknown" });
      f.receiptStatus = "success";
      for (const userOp of ["none", "failed", "other-wallet"] as const) {
        log.mockClear();
        f.userOp = userOp;
        expect(await svc.judge(input), userOp).toEqual({ outcome: "unknown" });
        expect(log, userOp).toHaveBeenCalledTimes(1);
      }
      log.mockRestore();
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
    it("환불이 아직이면 모름, 환불됨이면 로그와 금액, 블록 시각, 확인한 것", async () => {
      paid();
      expect(await svc.judgeRefund(ref, WALLET)).toEqual({ outcome: "unknown" });
      paid({ status: "refunded" });
      f.logs.set("refund", { name: "ErrandRefunded", args: { errandRef: ref, payer: WALLET, amount: 9_000n * WON }, txHash: keccak256(toBytes("tx-r")), logIndex: 0, blockNumber: 50n });
      expect(await svc.judgeRefund(ref, WALLET)).toEqual({
        outcome: "confirmed",
        txHash: keccak256(toBytes("tx-r")),
        logIndex: 0,
        blockNumber: 50n,
        amountAokrw: 9_000n * WON,
        atMs: 1_800_000_000_000,
        checked: { fromPayee: true, toWallet: true, sameErrand: true },
      });
    });

    it("다른 지갑의 결제거나 로그 인자가 다르면 인정하지 않는다", async () => {
      const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
      paid({ status: "refunded" });
      f.logs.set("refund", { name: "ErrandRefunded", args: { errandRef: ref, payer: WALLET, amount: 1n }, txHash: TX, logIndex: 0, blockNumber: 50n });
      expect(await svc.judgeRefund(ref, WALLET)).toEqual({ outcome: "unknown" });
      expect(await svc.judgeRefund(ref, OTHER_WALLET)).toEqual({ outcome: "unknown" });
      log.mockRestore();
    });
  });

  describe("toReceipt (보드 글 그대로, 확인한 줄만)", () => {
    const base = { title: "강남 화로 보증금", amountAokrw: 20_000n * WON, wallet: WALLET, serviceLabel: "예약 서비스", payee: PAYEE, txHash: TX, atMs: 1_800_000_000_000 };

    it("결제: 받은 곳은 서비스 이름과 짧은 정산 주소, 확인 줄은 넘긴 것만 (receipt.md 글 그대로)", () => {
      const r = svc.toReceipt({
        ...base,
        kind: "pay",
        proofs: [{ kind: "permission", serviceLabel: "예약 서비스" }, { kind: "perTxLimit", limitAokrw: 50_000n * WON }],
      });
      expect(r).toMatchObject({ kind: "pay", amount: "20,000원", fromText: "내 지갑 0x0000…00b2", toText: "예약 서비스 0x0000…00d4" });
      expect(r.proofs).toEqual(["예약 서비스에 준 권한 안", "한 번에 쓸 돈 50,000원 안"]);
      expect(r.txHashShort).toMatch(/^0x[0-9a-f]{4}…[0-9a-f]{4}$/);
      expect(r.explorerUrl).toContain("/tx/" + TX);
    });

    it("확인하지 않은 줄은 보내지 않는다", () => {
      expect(svc.toReceipt({ ...base, kind: "pay", proofs: [{ kind: "permission", serviceLabel: "예약 서비스" }] }).proofs).toEqual(["예약 서비스에 준 권한 안"]);
      expect(svc.toReceipt({ ...base, kind: "pay", proofs: [] }).proofs).toEqual([]);
    });

    it("환불: 금액 앞에 +, 보낸 곳은 서비스, 받은 곳은 내 지갑, 확인 줄은 refund-receipt.md 글 그대로", () => {
      const r = svc.toReceipt({ ...base, kind: "refund", proofs: [{ kind: "refundFrom", serviceLabel: "예약 서비스" }, { kind: "refundTo" }, { kind: "sameErrand" }] });
      expect(r).toMatchObject({ kind: "refund", amount: "+20,000원", fromText: "예약 서비스 0x0000…00d4", toText: "내 지갑 0x0000…00b2" });
      expect(r.proofs).toEqual(["보낸 곳: 예약 서비스", "받은 곳: 내 지갑", "결제했던 기록과 같은 심부름"]);
    });
  });
});
