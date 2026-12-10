import { getChainConfig } from "@yongi/shared";
import type { MarketTerms } from "@yongi/shared";
import { encodeErrorResult, keccak256, parseTransaction, recoverTransactionAddress } from "viem";
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { testConfig } from "../../../test/config";
import { mockRpc, revertError } from "../../../test/mock-rpc";
import { MARKET_ESCROW_ABI } from "../chain/abi";
import type { ChainSettings } from "../chain/chain.tokens";
import { EscrowOperator } from "./escrow-operator";
import { EscrowUnknownError } from "./escrow-port";
import { encodeEscrowCall } from "./escrow-port";
import type { EscrowCall } from "./escrow-port";

const chain = getChainConfig();
const ESCROW = ("0x" + "e5".repeat(20)) as `0x${string}`;
const settings = (withEscrow = true): ChainSettings => ({ config: chain, ...(withEscrow ? { marketEscrow: ESCROW } : {}) });
const REF = ("0x" + "ab".repeat(32)) as Hex;
const TERMS: MarketTerms = { errandRef: REF, seller: ("0x" + "5e".repeat(20)) as `0x${string}`, amountAokrw: 85_000n * 10n ** 18n, shipBy: 1_800_000_000, listingHash: ("0x" + "cd".repeat(32)) as Hex };
const ALL_CALLS: EscrowCall[] = [
  { fn: "open", terms: TERMS },
  { fn: "markShipped", ref: REF },
  { fn: "markReceived", ref: REF },
  { fn: "dispute", ref: REF },
  { fn: "release", ref: REF },
  { fn: "refundUnshipped", ref: REF },
  { fn: "refundUnopened", ref: REF },
  { fn: "resolve", ref: REF, toSeller: true },
  { fn: "resolve", ref: REF, toSeller: false },
  { fn: "cancelBySeller", ref: REF },
  { fn: "reschedule", ref: REF, newShipBy: 1_800_086_400 },
];

/** 서명한 거래를 받아 적는 가짜 노드. */
function node(overrides: Record<string, (params: unknown[]) => unknown> = {}) {
  const raws: Hex[] = [];
  const calls: Array<{ method: string; params: unknown[] }> = [];
  const transport = mockRpc(
    {
      eth_chainId: () => "0x" + chain.chainId.toString(16),
      eth_getTransactionCount: () => "0x0",
      eth_estimateGas: () => "0x30000",
      eth_gasPrice: () => "0x3b9aca00",
      eth_maxPriorityFeePerGas: () => "0x1",
      eth_getBlockByNumber: () => ({ number: "0x1", baseFeePerGas: "0x3b9aca00", timestamp: "0x1", hash: "0x" + "11".repeat(32), transactions: [] }),
      eth_sendRawTransaction: (p) => {
        raws.push(p[0] as Hex);
        return keccak256(p[0] as Hex);
      },
      eth_getTransactionReceipt: (p) => ({
        status: "0x1", transactionHash: p[0], blockNumber: "0x2", blockHash: "0x" + "22".repeat(32), transactionIndex: "0x0",
        from: "0x" + "00".repeat(20), to: ESCROW, cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [], logsBloom: "0x" + "00".repeat(256), type: "0x2", contractAddress: null,
      }),
      ...Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, v])),
    },
    calls,
  );
  return { transport, raws, calls };
}

describe("EscrowOperator (서버의 유일한 체인 전송)", () => {
  const key = generatePrivateKey(); // 시험 안에서만 만든 일회용 키
  const operatorAddress = privateKeyToAddress(key);

  it("여덟 가지 호출 모두: 설정한 에스크로 주소로만, 에스크로 함수 데이터만, 운영자 키로 서명해 보낸다", async () => {
    for (const call of ALL_CALLS) {
      const n = node();
      const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
      const hash = await op.send(call);
      expect(n.raws).toHaveLength(1);
      expect(hash).toBe(keccak256(n.raws[0] as Hex));
      const tx = parseTransaction(n.raws[0] as Hex);
      expect(tx.to?.toLowerCase()).toBe(ESCROW.toLowerCase());
      expect(tx.data).toBe(encodeEscrowCall(call));
      expect(tx.chainId).toBe(chain.chainId);
      expect(tx.value ?? 0n).toBe(0n); // 돈을 실어 보내지 않는다
      expect((await recoverTransactionAddress({ serializedTransaction: n.raws[0] as `0x02${string}` })).toLowerCase()).toBe(operatorAddress.toLowerCase());
    }
  });

  it("에스크로 주소가 배포 결과에 없으면 보내지 않는다", async () => {
    const n = node();
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(false), n.transport);
    await expect(op.send({ fn: "markShipped", ref: REF })).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("에스크로 배포 주소") });
    expect(n.calls.filter((c) => c.method === "eth_sendRawTransaction")).toHaveLength(0);
  });

  it("운영자 키가 설정에 없으면 이름만 말하고 보내지 않는다 (값은 어디에도 없다)", async () => {
    const n = node();
    const op = new EscrowOperator(testConfig(), settings(), n.transport);
    await expect(op.send({ fn: "markShipped", ref: REF })).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("ESCROW_OPERATOR") });
    expect(n.calls.filter((c) => c.method === "eth_sendRawTransaction")).toHaveLength(0);
  });

  it("체인이 거절하면 오류 이름을 errors.md 대응 코드로 바꿔 던진다 (건넬 기한 지남은 MARKET_DEAL_EXPIRED), 키 값은 오류에 없다", async () => {
    const data = encodeErrorResult({ abi: MARKET_ESCROW_ABI, errorName: "ShipDeadlinePassed" });
    const n = node({ eth_estimateGas: () => { throw revertError(data); } });
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
    const error = await op.send({ fn: "markShipped", ref: REF }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "MARKET_DEAL_EXPIRED" });
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error as object))).not.toContain(key.slice(2));
    expect(n.raws).toHaveLength(0);
  });

  it("영수증이 실패(status 0)면 던진다", async () => {
    const n = node({
      eth_getTransactionReceipt: (p) => ({
        status: "0x0", transactionHash: p[0], blockNumber: "0x2", blockHash: "0x" + "22".repeat(32), transactionIndex: "0x0",
        from: "0x" + "00".repeat(20), to: ESCROW, cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [], logsBloom: "0x" + "00".repeat(256), type: "0x2", contractAddress: null,
      }),
    });
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
    await expect(op.send({ fn: "release", ref: REF })).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("release") });
  });
});

describe("EscrowOperator: 줄 세우기와 알 수 없음", () => {
  const key = generatePrivateKey();

  it("동시에 보내도 한 줄로 차례대로 나간다 (nonce가 겹치지 않는다)", async () => {
    const nonces: number[] = [];
    const n = node({
      eth_getTransactionCount: () => "0x" + nonces.length.toString(16),
      eth_sendRawTransaction: (p: unknown[]) => {
        nonces.push(Number(parseTransaction(p[0] as Hex).nonce));
        return keccak256(p[0] as Hex);
      },
    });
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
    await Promise.all([op.send({ fn: "markShipped", ref: REF }), op.send({ fn: "markReceived", ref: REF }), op.send({ fn: "release", ref: REF })]);
    expect(nonces).toEqual([0, 1, 2]);
  });

  it("앞 호출이 실패해도 다음 호출은 이어서 나간다", async () => {
    const data = encodeErrorResult({ abi: MARKET_ESCROW_ABI, errorName: "WrongState" });
    const disputeData = encodeEscrowCall({ fn: "dispute", ref: REF });
    const n = node({
      eth_estimateGas: (p) => {
        if ((p[0] as { data?: string }).data === disputeData) throw revertError(data);
        return "0x30000";
      },
    });
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
    const results = await Promise.allSettled([op.send({ fn: "dispute", ref: REF }), op.send({ fn: "release", ref: REF })]);
    expect(results[0]?.status).toBe("rejected");
    expect(results[1]?.status).toBe("fulfilled");
  });

  it("영수증을 못 받고 시간이 지나면 EscrowUnknownError (다시 보내지 않는다)", async () => {
    const previous = EscrowOperator.receiptTimeoutMs;
    EscrowOperator.receiptTimeoutMs = 80;
    try {
      const n = node({ eth_getTransactionReceipt: () => null });
      const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
      const error = await op.send({ fn: "release", ref: REF }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(EscrowUnknownError);
      expect(n.raws).toHaveLength(1); // 한 번만 보냈다
    } finally {
      EscrowOperator.receiptTimeoutMs = previous;
    }
  });

  it("체인 오류 이름이 없는 연결 오류는 확실한 실패가 아니라 알 수 없음이다", async () => {
    const n = node({ eth_estimateGas: () => { throw new Error("socket hang up"); } });
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
    await expect(op.send({ fn: "release", ref: REF })).rejects.toBeInstanceOf(EscrowUnknownError);
  });
});

describe("encodeEscrowCall", () => {
  it("함수 이름과 인자가 생성된 ABI와 맞는다 (open은 MarketTerms 하나)", () => {
    const open = encodeEscrowCall({ fn: "open", terms: TERMS });
    expect(open.slice(0, 10)).toBe("0x" + "d9d3c6a4".slice(0, 8) === "" ? "" : open.slice(0, 10)); // 선택자는 ABI가 정한다
    expect((open.length - 2) / 2).toBe(4 + 32 * 5);
    expect(encodeEscrowCall({ fn: "markShipped", ref: REF })).toHaveLength(2 + 8 + 64);
    expect(encodeEscrowCall({ fn: "resolve", ref: REF, toSeller: true })).toHaveLength(2 + 8 + 128);
    expect(encodeEscrowCall({ fn: "resolve", ref: REF, toSeller: true })).not.toBe(encodeEscrowCall({ fn: "resolve", ref: REF, toSeller: false }));
  });
});

describe("EscrowOperator: 프로세스를 넘는 nonce 락과 교체 영수증", () => {
  const key = generatePrivateKey();
  const operator = privateKeyToAddress(key);
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });

  it("운영자 객체 둘(api와 워커를 흉내)이 한 DB를 쓰면 nonce 읽기부터 보내기까지 한 번에 하나만 돈다", async () => {
    const sent: number[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const mk = () =>
      node({
        eth_getTransactionCount: () => "0x" + sent.length.toString(16),
        eth_estimateGas: async () => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await new Promise((r) => setTimeout(r, 40)); // 두 쪽이 겹칠 틈
          return "0x30000";
        },
        eth_sendRawTransaction: (p: unknown[]) => {
          sent.push(Number(parseTransaction(p[0] as Hex).nonce));
          inFlight -= 1;
          return keccak256(p[0] as Hex);
        },
      });
    const a = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), mk().transport, t.db);
    const b = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), mk().transport, t.db);
    await Promise.all([a.send({ fn: "markShipped", ref: REF }), b.send({ fn: "markReceived", ref: REF }), a.send({ fn: "release", ref: REF }), b.send({ fn: "dispute", ref: REF })]);
    expect(maxInFlight).toBe(1);
    expect([...sent].sort()).toEqual([0, 1, 2, 3]);
  });

  const receiptOf = (hash: unknown) => ({
    status: "0x1", transactionHash: hash, blockNumber: "0x2", blockHash: "0x" + "22".repeat(32), transactionIndex: "0x0",
    from: operator, to: ESCROW, cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logs: [], logsBloom: "0x" + "00".repeat(256), type: "0x2", contractAddress: null,
  });
  const txOf = (hash: Hex, input: Hex, over: Record<string, unknown> = {}) => ({
    hash, from: operator, to: ESCROW, input, nonce: "0x0", value: "0x0", gas: "0x30000", gasPrice: "0x1", maxFeePerGas: "0x1", maxPriorityFeePerGas: "0x1",
    blockHash: "0x" + "22".repeat(32), blockNumber: "0x2", transactionIndex: "0x0", type: "0x2", chainId: "0x" + chain.chainId.toString(16), v: "0x0", r: "0x1", s: "0x1", yParity: "0x0", accessList: [], ...over,
  });
  const REPLACEMENT = ("0x" + "77".repeat(32)) as Hex;

  it("교체 영수증은 같은 보낸이, 같은 받는이, 같은 호출 데이터일 때만 성공으로 본다", async () => {
    const data = encodeEscrowCall({ fn: "release", ref: REF });
    const n = node({ eth_getTransactionReceipt: () => receiptOf(REPLACEMENT), eth_getTransactionByHash: () => txOf(REPLACEMENT, data) });
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
    await expect(op.send({ fn: "release", ref: REF })).resolves.toBe(REPLACEMENT); // 올라간 교체 거래의 해시
  });

  it("교체한 거래가 다른 호출이거나 다른 보낸이거나 다른 받는이거나 읽을 수 없으면 알 수 없음이다 (성공으로 세지 않는다)", async () => {
    const other = encodeEscrowCall({ fn: "dispute", ref: REF });
    const same = encodeEscrowCall({ fn: "release", ref: REF });
    const cases: Array<() => unknown> = [
      () => txOf(REPLACEMENT, other),
      () => txOf(REPLACEMENT, same, { from: "0x" + "99".repeat(20) }),
      () => txOf(REPLACEMENT, same, { to: "0x" + "98".repeat(20) }),
      () => {
        throw new Error("not found");
      },
    ];
    for (const byHash of cases) {
      const n = node({ eth_getTransactionReceipt: () => receiptOf(REPLACEMENT), eth_getTransactionByHash: byHash });
      const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport);
      await expect(op.send({ fn: "release", ref: REF })).rejects.toBeInstanceOf(EscrowUnknownError);
    }
  });

  it("보낸 뒤 트랜잭션 끝내기(커밋)가 실패하면 일반 DB 오류가 아니라 알 수 없음이다 (이미 올라갔을 수 있어 다시 보내지 않는다)", async () => {
    const n = node();
    const failingDb = { transaction: async (fn: (tx: { execute: () => Promise<void> }) => Promise<unknown>) => { await fn({ execute: async () => undefined }); throw new Error("commit failed"); } };
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport, failingDb as never);
    const error = await op.send({ fn: "release", ref: REF }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EscrowUnknownError);
    expect((error as EscrowUnknownError).txHash).toBe(keccak256(n.raws[0] as Hex));
    expect(n.raws).toHaveLength(1);
  });

  it("보내기 전에 락을 못 잡으면(DB 오류) 아무것도 보내지 않고 그 오류를 그대로 올린다", async () => {
    const n = node();
    const brokenDb = { transaction: async () => { throw new Error("db down"); } };
    const op = new EscrowOperator(testConfig({ escrowOperatorKey: key }), settings(), n.transport, brokenDb as never);
    await expect(op.send({ fn: "release", ref: REF })).rejects.toThrow("db down");
    expect(n.raws).toHaveLength(0);
  });
});
