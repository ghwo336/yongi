import { onchainServiceId, AppErrorCode, ESCROW_ERROR_CODES, PCL_ERROR_CODES, ROUTER_ERROR_CODES, TESTNET } from "@yongi/shared";
import type { Address, ServiceId } from "@yongi/shared";
import { concat, encodeAbiParameters, encodeErrorResult, encodeEventTopics, encodeFunctionResult, keccak256, toBytes, zeroHash } from "viem";
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { mockRpc, revertError } from "../../../test/mock-rpc";
import { ERRAND_ROUTER_ABI, MARKET_ESCROW_ABI, PCL_ERRORS_ABI, IDENTITY_REGISTRY_ABI } from "./abi";
import { ChainReader, IDENTITY_LOG_WINDOW, IDENTITY_MAX_WINDOWS, MAX_LOG_BLOCK_RANGE } from "./chain-reader";
import { decodeChainError } from "./decode-chain-error";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
const REF = keccak256(toBytes("errand-1"));
const SVC = onchainServiceId("order-mock");

/**
 * errors.md "ErrandRouter 오류 → AppErrorCode" 표 그대로 (시험이 가진 사본). shared 대응표가 표와 어긋나면 여기서 잡힌다.
 * 입력 바이트는 로컬 ABI로 encodeErrorResult 해서 만든다.
 */
const ROUTER_TABLE: Array<{ name: string; args?: readonly unknown[]; code: AppErrorCode }> = [
  { name: "WalletPaused", code: "CHAIN_PAUSED" },
  { name: "NotEnrolled", code: "CHAIN_NOT_ENROLLED" },
  { name: "NoAgentIdentity", code: "CHAIN_NOT_ENROLLED" },
  { name: "ServiceInactive", args: [SVC], code: "SERVICE_UNAVAILABLE" },
  { name: "ServiceDisabled", args: [SVC], code: "CHAIN_SERVICE_DISABLED" },
  { name: "ServiceExpired", args: [SVC, 1_700_000_000n], code: "CHAIN_SERVICE_EXPIRED" },
  { name: "BadAmount", code: "INTERNAL" },
  { name: "BadWindow", code: "INTERNAL" },
  { name: "ExceededServicePerTx", args: [5n * 10n ** 18n, 9n * 10n ** 18n], code: "CHAIN_SERVICE_PER_TX" },
  { name: "ExceededServicePeriodLimit", args: [10n * 10n ** 18n, 12n * 10n ** 18n, 1_700_086_400n], code: "CHAIN_SERVICE_PERIOD_LIMIT" },
  { name: "ErrandExists", args: [REF], code: "CHAIN_DUPLICATE_ERRAND" },
  { name: "NotPayee", code: "INTERNAL" },
  { name: "NotPaid", code: "INTERNAL" },
  { name: "TransferFailed", code: "INTERNAL" },
  { name: "RegistryNotSet", code: "INTERNAL" },
  { name: "ServiceExists", args: [REF], code: "INTERNAL" },
  { name: "ZeroPayee", code: "INTERNAL" },
];

const ESCROW_TABLE: Array<{ name: string; code: AppErrorCode }> = [
  { name: "BadTerms", code: "INTERNAL" },
  { name: "NotFunded", code: "INTERNAL" },
  { name: "WrongState", code: "INTERNAL" },
  { name: "TooEarly", code: "INTERNAL" },
  { name: "TooLate", code: "MARKET_DISPUTE_CLOSED" },
  { name: "NotResolver", code: "INTERNAL" },
  { name: "NotParty", code: "INTERNAL" },
  { name: "BadSignature", code: "INTERNAL" },
  { name: "ShipDeadlinePassed", code: "MARKET_DEAL_EXPIRED" },
  { name: "TransferFailed", code: "INTERNAL" },
];

describe("shared의 onchainServiceId는 viem keccak256과 같다", () => {
  it("짧은 글, 한글, 한 블록(136바이트)을 넘는 글", () => {
    for (const text of ["", "order-mock", "reservation-mock", "용이", "가".repeat(100), "a".repeat(136), "a".repeat(137), "b".repeat(1000)]) {
      expect(onchainServiceId(text), text.slice(0, 12)).toBe(keccak256(toBytes(text)));
    }
  });
});

describe("decodeChainError: ErrandRouter 오류 17개", () => {
  it("표가 17줄이고 shared 대응표와 같은 이름 집합이다", () => {
    expect(ROUTER_TABLE).toHaveLength(17);
    expect(ROUTER_TABLE.map((r) => r.name).sort()).toEqual(Object.keys(ROUTER_ERROR_CODES).sort());
  });

  it.each(ROUTER_TABLE)("$name -> $code", ({ name, args, code }) => {
    const data = encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: name as never, args: args as never } as never);
    const decoded = decodeChainError(data);
    expect(decoded.source).toBe("router");
    expect(decoded.name).toBe(name);
    expect(decoded.code).toBe(code);
    expect(AppErrorCode.safeParse(decoded.code).success).toBe(true);
  });

  it("인자 이름과 값, 서비스 id를 준다 (화면 글은 cards가 만든다)", () => {
    const period = decodeChainError(
      encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ExceededServicePeriodLimit", args: [10n * 10n ** 18n, 12n * 10n ** 18n, 1_700_086_400n] }),
    );
    expect(period.named).toEqual({ periodLimit: 10n * 10n ** 18n, wouldBeUsed: 12n * 10n ** 18n, resetAt: 1_700_086_400n });
    const disabled = decodeChainError(encodeErrorResult({ abi: ERRAND_ROUTER_ABI, errorName: "ServiceDisabled", args: [SVC] }));
    expect(disabled.serviceId).toBe(SVC);
    expect(Object.values(disabled.named)).toEqual([SVC]);
  });
});

describe("decodeChainError: 에스크로, PCL, 모르는 바이트", () => {
  it.each(ESCROW_TABLE)("에스크로 $name -> $code", ({ name, code }) => {
    const decoded = decodeChainError(encodeErrorResult({ abi: MARKET_ESCROW_ABI, errorName: name as never }));
    // TransferFailed는 라우터와 같은 서명이라 라우터로 풀린다 (둘 다 INTERNAL)
    expect(decoded.code).toBe(code);
    expect(ESCROW_ERROR_CODES[name as keyof typeof ESCROW_ERROR_CODES]).toBe(code);
  });

  it("PCL 오류 두 개 (이름은 확인됨, 테스트넷 녹화는 1b)", () => {
    const per = decodeChainError(encodeErrorResult({ abi: PCL_ERRORS_ABI, errorName: "ExceededAgentTransferLimit", args: [10n ** 18n, 2n * 10n ** 18n] }));
    expect(per).toMatchObject({ source: "pcl", code: "CHAIN_PER_TX_LIMIT" });
    expect(per.named).toEqual({ max: 10n ** 18n, value: 2n * 10n ** 18n });
    const unset = decodeChainError(
      encodeErrorResult({ abi: PCL_ERRORS_ABI, errorName: "AgentTransferLimitMetadataInvalid", args: ["empty metadata value"] }),
    );
    expect(unset).toMatchObject({ source: "pcl", code: "CHAIN_LIMIT_UNSET" });
    expect(Object.keys(PCL_ERROR_CODES)).toHaveLength(2);
    // errors.md가 적은 셀렉터 0x7365bf4c와 같다
    expect(encodeErrorResult({ abi: PCL_ERRORS_ABI, errorName: "AgentTransferLimitMetadataInvalid", args: ["x"] }).startsWith("0x7365bf4c")).toBe(true);
  });

  it("모르는 바이트, 빈 데이터, 표준 Error(string), 16진수가 아닌 것은 INTERNAL", () => {
    for (const input of ["0xdeadbeef", "0x", "not hex", undefined, null, new Error("x")]) {
      const decoded = decodeChainError(input);
      expect(decoded).toMatchObject({ source: "unknown", name: null, code: "INTERNAL", named: {} });
    }
    const standard = decodeChainError("0x08c379a0" + "00".repeat(31) + "20" + "00".repeat(31) + "00");
    expect(standard).toMatchObject({ source: "unknown", code: "INTERNAL", named: {} });
  });

  it("모든 라우터 오류 이름이 ABI에 있다 (표와 ABI가 어긋나면 잡는다)", () => {
    const names = new Set<string>(ERRAND_ROUTER_ABI.filter((i) => i.type === "error").map((i) => i.name));
    for (const name of Object.keys(ROUTER_ERROR_CODES)) expect(names.has(name), name).toBe(true);
  });
});

describe("ChainReader (mock 전송, 실제 네트워크 없음)", () => {
  const settings = { config: TESTNET, errandRouter: ROUTER };
  const make = (handlers: Parameters<typeof mockRpc>[0]) => new ChainReader(settings, mockRpc(handlers));

  it("balance, latestBlock", async () => {
    const reader = make({
      eth_getBalance: () => "0x" + (7n * 10n ** 18n).toString(16),
      eth_getBlockByNumber: () => ({
        number: "0x10",
        hash: zeroHash,
        parentHash: zeroHash,
        timestamp: "0x65f1a2b0",
        transactions: [],
        gasLimit: "0x0",
        gasUsed: "0x0",
        miner: WALLET,
        nonce: "0x0000000000000000",
        difficulty: "0x0",
        totalDifficulty: "0x0",
        extraData: "0x",
        logsBloom: "0x" + "00".repeat(256),
        receiptsRoot: zeroHash,
        sha3Uncles: zeroHash,
        size: "0x0",
        stateRoot: zeroHash,
        transactionsRoot: zeroHash,
        uncles: [],
      }),
    });
    expect(await reader.balance(WALLET)).toBe(7n * 10n ** 18n);
    const block = await reader.latestBlock();
    expect(block.number).toBe(16n);
    expect(block.timestampMs).toBe(0x65f1a2b0 * 1000);
  });

  it("receipt: 없으면 null", async () => {
    const reader = make({ eth_getTransactionReceipt: () => null });
    expect(await reader.receipt(REF)).toBeNull();
  });

  it("router.serviceStatus는 체인 값을 ms와 bigint로 푼다", async () => {
    const calls: Array<{ method: string; params: unknown[] }> = [];
    const reader = new ChainReader(
      settings,
      mockRpc(
        {
          eth_call: () =>
            encodeFunctionResult({
              abi: ERRAND_ROUTER_ABI,
              functionName: "serviceStatus",
              result: [true, true, 5n * 10n ** 18n, 100n * 10n ** 18n, 604800n, 1_900_000_000n, 30n * 10n ** 18n, 1_800_000_000n],
            }),
        },
        calls,
      ),
    );
    const status = await reader.router.serviceStatus(WALLET, "order-mock" as ServiceId);
    expect(status).toEqual({
      active: true,
      enabled: true,
      perTxCap: 5n * 10n ** 18n,
      periodLimit: 100n * 10n ** 18n,
      windowSec: 604800,
      expiresAtMs: 1_900_000_000_000,
      used: 30n * 10n ** 18n,
      resetAtMs: 1_800_000_000_000,
    });
    // 서비스 id는 keccak256(문자열)로 보낸다
    expect(JSON.stringify(calls[0]?.params)).toContain(SVC.slice(2));
  });

  it("router.payment: status 0, 1, 2를 이름으로", async () => {
    const reader = make({
      eth_call: () =>
        encodeFunctionResult({
          abi: ERRAND_ROUTER_ABI,
          functionName: "payments",
          result: [WALLET, SVC, ROUTER, 9n * 10n ** 18n, 1_700_000_000n, 1, REF],
        }),
    });
    const p = await reader.router.payment(REF);
    expect(p).toMatchObject({ payer: WALLET, amount: 9n * 10n ** 18n, status: "paid", quoteHash: REF, paidAtMs: 1_700_000_000_000 });
  });

  it("router.logs: 이벤트를 이름과 인자로 풀고, errandRef로 거르고, 순서대로 준다", async () => {
    const paidTopic0 = encodeEventTopics({ abi: ERRAND_ROUTER_ABI, eventName: "ErrandPaid" })[0];
    const refundedTopics = encodeEventTopics({ abi: ERRAND_ROUTER_ABI, eventName: "ErrandRefunded", args: { errandRef: REF, payer: WALLET } });
    const paidTopics = encodeEventTopics({ abi: ERRAND_ROUTER_ABI, eventName: "ErrandPaid", args: { errandRef: REF, payer: WALLET, serviceId: SVC } });
    expect(paidTopics[0]).toBe(paidTopic0);
    const paidLog = {
      address: ROUTER, blockHash: zeroHash, blockNumber: "0x5", logIndex: "0x1", transactionHash: keccak256(toBytes("tx-a")), transactionIndex: "0x0", removed: false,
      topics: paidTopics,
      data: encodeAbiParameters(
        [{ type: "address" }, { type: "uint256" }, { type: "bytes32" }],
        [ROUTER, 9n * 10n ** 18n, REF],
      ),
    };
    const refundLog = {
      address: ROUTER, blockHash: zeroHash, blockNumber: "0x7", logIndex: "0x0", transactionHash: keccak256(toBytes("tx-b")), transactionIndex: "0x0", removed: false,
      topics: refundedTopics,
      data: encodeAbiParameters([{ type: "uint256" }], [9n * 10n ** 18n]),
    };
    const seen: unknown[][] = [];
    const reader = make({
      eth_getLogs: (params) => {
        seen.push(params);
        const filter = params[0] as { topics: string[] };
        return filter.topics[0] === paidTopic0 ? [paidLog] : filter.topics[0] === refundedTopics[0] ? [refundLog] : [];
      },
    });
    const logs = await reader.router.logs({ fromBlock: 0n, toBlock: 10n, errandRef: REF });
    expect(logs.map((l) => l.name)).toEqual(["ErrandPaid", "ErrandRefunded"]);
    expect(logs[0]).toMatchObject({ txHash: keccak256(toBytes("tx-a")), logIndex: 1, blockNumber: 5n });
    expect(logs[0]?.args).toMatchObject({ errandRef: REF, payer: WALLET, amount: 9n * 10n ** 18n, quoteHash: REF });
    // errandRef가 indexed 칸이 아닌 이벤트(Paused 등)는 요청하지 않는다
    expect(seen).toHaveLength(2);
    const onlyPaid = await reader.router.logs({ fromBlock: 0n, toBlock: 10n, errandRef: REF, names: ["ErrandPaid"] });
    expect(onlyPaid.map((l) => l.name)).toEqual(["ErrandPaid"]);
  });

  it("router.logs: 상한보다 넓은 범위는 상한 크기로 쪼개 읽는다 (RPC 범위 제한)", async () => {
    const ranges: Array<[bigint, bigint]> = [];
    const reader = make({
      eth_getLogs: (params) => {
        const f = params[0] as { fromBlock: string; toBlock: string };
        const range: [bigint, bigint] = [BigInt(f.fromBlock), BigInt(f.toBlock)];
        if (range[1] - range[0] + 1n > MAX_LOG_BLOCK_RANGE) throw new Error("범위가 너무 넓다");
        ranges.push(range);
        return [];
      },
    });
    await reader.router.logs({ fromBlock: 10n, toBlock: 5_000n, names: ["ErrandPaid"] });
    expect(ranges).toEqual([[10n, 2_009n], [2_010n, 4_009n], [4_010n, 5_000n]]);
  });

  it("8004 로그는 0블록부터 훑지 않는다: 시작 블록이 설정에 없으면 설정 없음 오류", async () => {
    const bare = new ChainReader({ config: { ...TESTNET, identityRegistryFromBlock: null }, errandRouter: ROUTER }, mockRpc({}));
    expect(() => bare.identityFromBlock()).toThrow(/시작 블록/);
    await expect(bare.identity.agentIds(WALLET)).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("시작 블록") });
    const reader = new ChainReader({ config: { ...TESTNET, identityRegistryFromBlock: 77 }, errandRouter: ROUTER, routerFromBlock: 12n }, mockRpc({}));
    expect(reader.identityFromBlock()).toBe(77n);
    expect(reader.routerFromBlock()).toBe(12n);
  });

  it("escrow.deal은 에스크로 거래 상태 숫자와 판매자, 금액, 건넬 기한(ms)을 읽는다. 에스크로 주소가 없으면 설정 없음 오류", async () => {
    const escrowAddr = ("0x" + "e5".repeat(20)) as `0x${string}`;
    const seen: unknown[][] = [];
    const reader = new ChainReader(
      { config: TESTNET, errandRouter: ROUTER, marketEscrow: escrowAddr },
      mockRpc({ eth_call: (p) => (seen.push(p), encodeFunctionResult({ abi: MARKET_ESCROW_ABI, functionName: "deals", result: [WALLET, 85n * 10n ** 18n, 1_800_000_000n, 0n, 0n, 2] })) }),
    );
    const deal = await reader.escrow.deal(REF);
    expect(deal).toEqual({ status: 2, seller: WALLET, amount: 85n * 10n ** 18n, shipByMs: 1_800_000_000_000 });
    expect((seen[0]?.[0] as { to: string }).to.toLowerCase()).toBe(escrowAddr);
    await expect(new ChainReader({ config: TESTNET, errandRouter: ROUTER }, mockRpc({})).escrow.deal(REF)).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("에스크로 배포 주소") });
  });

  it("라우터 주소가 설정에 없으면 설정 없음 오류로 실패한다 (조용히 다른 값으로 바꾸지 않는다)", async () => {
    const reader = new ChainReader({ config: TESTNET }, mockRpc({}));
    await expect(reader.router.paused(WALLET)).rejects.toMatchObject({ code: "INTERNAL", message: expect.stringContaining("ErrandRouter") });
    await expect(reader.eas.attestation(REF)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("EAS") });
    expect(() => reader.eas.pinned()).toThrow(/스키마/);
  });

  it("identity.transferLimit: 빈 값은 null, 값이 있으면 uint256", async () => {
    const empty = make({ eth_call: () => encodeFunctionResult({ abi: IDENTITY_REGISTRY_ABI, functionName: "getMetadata", result: "0x" }) });
    expect(await empty.identity.transferLimit(1n)).toBeNull();
    const set = make({
      eth_call: () =>
        encodeFunctionResult({
          abi: IDENTITY_REGISTRY_ABI,
          functionName: "getMetadata",
          result: encodeAbiParameters([{ type: "uint256" }], [50_000n * 10n ** 18n]),
        }),
    });
    expect(await set.identity.transferLimit(1n)).toBe(50_000n * 10n ** 18n);
  });

  describe("simulate (dry run)", () => {
    const call = { to: ROUTER, data: "0x" as Hex, value: 9n * 10n ** 18n };

    it("성공하면 ok", async () => {
      const reader = make({ eth_call: () => "0x" });
      expect(await reader.simulate([call], WALLET)).toEqual({ ok: true });
    });

    it("되돌림이면 바이트를 풀어 AppErrorCode와 사실 줄을 준다", async () => {
      const data = encodeErrorResult({
        abi: ERRAND_ROUTER_ABI,
        errorName: "ExceededServicePerTx",
        args: [5n * 10n ** 18n, 9n * 10n ** 18n],
      });
      const reader = make({
        eth_call: () => {
          throw revertError(data);
        },
      });
      const result = await reader.simulate([call], WALLET);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("CHAIN_SERVICE_PER_TX");
        expect(result.error.named).toEqual({ perTxCap: 5n * 10n ** 18n, amount: 9n * 10n ** 18n });
      }
    });

    it("풀 수 없는 되돌림은 INTERNAL", async () => {
      const reader = make({
        eth_call: () => {
          throw revertError(concat(["0xdeadbeef", zeroHash]));
        },
      });
      const result = await reader.simulate([call], WALLET);
      expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    });
  });
});


describe("identity.agentIds (balanceOf, 거꾸로 창 읽기, 닫힌 실패)", () => {
  const FROM = 1_000;
  const HEAD = 100_000n;
  // verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
  const OTHER = "0x00000000000000000000000000000000000000c3" as Address;

  /** 가짜 8004 레지스트리와 지갑. owners: id -> 주인, regs: id -> 등록한 블록, created: 지갑에 코드가 생긴 블록. */
  function world(opts: { owners: Record<string, Address>; regs: Record<string, bigint>; created?: bigint; head?: bigint; logsFail?: boolean; ownerOfFails?: boolean; drift?: boolean }) {
    const reader0 = TESTNET.contracts.identityRegistry as Address;
    const calls: Array<{ method: string; params: unknown[] }> = [];
    const windows: Array<[bigint, bigint]> = [];
    let count0 = 0;
    const head = opts.head ?? HEAD;
    const created = opts.created ?? 2_000n;
    const mine = (): bigint => BigInt(Object.values(opts.owners).filter((o) => o.toLowerCase() === WALLET.toLowerCase()).length);
    const transport = mockRpc(
      {
        eth_blockNumber: () => "0x" + (head + (opts.drift === true ? BigInt(count0++) * 5n : 0n)).toString(16),
        eth_getCode: (p) => (BigInt(p[1] as string) >= created || p[1] === "latest" ? "0x6001" : "0x"),
        eth_call: (p) => {
          const data = (p[0] as { data: Hex }).data;
          if (data.startsWith("0x70a08231")) return encodeFunctionResult({ abi: IDENTITY_REGISTRY_ABI, functionName: "balanceOf", result: mine() });
          if (opts.ownerOfFails === true) throw new Error("rpc timeout");
          const id = BigInt("0x" + data.slice(10));
          const owner = opts.owners[id.toString()];
          if (owner === undefined) throw revertError("0x7e273289" as Hex);
          return encodeFunctionResult({ abi: IDENTITY_REGISTRY_ABI, functionName: "ownerOf", result: owner });
        },
        eth_getLogs: (p) => {
          if (opts.logsFail === true) throw new Error("rpc down");
          const f = p[0] as { fromBlock: string; toBlock: string };
          const range: [bigint, bigint] = [BigInt(f.fromBlock), BigInt(f.toBlock)];
          if (range[1] - range[0] >= IDENTITY_LOG_WINDOW) throw new Error("maximum [from, to] blocks distance: 10000");
          windows.push(range);
          return Object.entries(opts.regs)
            .filter(([, blk]) => blk >= range[0] && blk <= range[1])
            .map(([id, blk]) => ({
              address: reader0, blockHash: zeroHash, blockNumber: "0x" + blk.toString(16), logIndex: "0x0",
              transactionHash: keccak256(toBytes("tx" + id)), transactionIndex: "0x0", removed: false,
              topics: encodeEventTopics({ abi: IDENTITY_REGISTRY_ABI, eventName: "Registered", args: { agentId: BigInt(id), owner: WALLET } }),
              data: encodeAbiParameters([{ type: "string" }], ["ipfs://x"]),
            }));
        },
      },
      calls,
    );
    const reader = new ChainReader({ config: { ...TESTNET, identityRegistryFromBlock: FROM }, errandRouter: ROUTER }, transport);
    return { reader, calls, windows };
  }
  const count = (calls: Array<{ method: string }>, m: string): number => calls.filter((c) => c.method === m).length;

  it("balanceOf가 0이면 getLogs 없이 빈 목록", async () => {
    const w = world({ owners: { "7": OTHER }, regs: {} });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([]);
    expect(count(w.calls, "eth_getLogs")).toBe(0);
    expect(count(w.calls, "eth_getCode")).toBe(0);
  });

  it("방금 등록했으면 첫 창에서 찾고 멈춘다 (지갑 생성 블록 탐색도 없다)", async () => {
    const w = world({ owners: { "42": WALLET }, regs: { "42": HEAD - 5n } });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([42n]);
    expect(w.windows).toEqual([[HEAD - IDENTITY_LOG_WINDOW + 1n, HEAD]]);
    expect(count(w.calls, "eth_getCode")).toBe(0);
  });

  it("오래전 등록은 창 10,000 블록씩 거꾸로 읽고, 지갑이 만들어진 블록을 아래쪽 끝으로 쓴다", async () => {
    const w = world({ owners: { "1": WALLET, "2": WALLET }, regs: { "1": 2_500n, "2": 2_000n }, created: 2_000n });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([1n, 2n]);
    for (const [f, t] of w.windows) expect(t - f).toBeLessThan(IDENTITY_LOG_WINDOW);
    // 마지막 창은 지갑 생성 블록(2000, 포함)에서 끝난다. 그 아래(1000..1999)는 읽지 않는다
    expect(w.windows.at(-1)?.[0]).toBe(2_000n);
    expect(w.windows[0]).toEqual([HEAD - IDENTITY_LOG_WINDOW + 1n, HEAD]);
    expect(count(w.calls, "eth_getCode")).toBeGreaterThan(1);
  });

  it("캐시한 id가 모두 이 지갑 것이고 개수가 balanceOf와 같으면 getLogs 없이 돌려준다 (이어 읽기)", async () => {
    const w = world({ owners: { "3": WALLET }, regs: { "3": 50_000n } });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([3n]);
    const before = count(w.calls, "eth_getLogs");
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([3n]);
    expect(count(w.calls, "eth_getLogs")).toBe(before);
  });

  it("서버 재시작(빈 메모리 캐시) 뒤에도 DB 힌트가 맞으면 getLogs 없이 통과, 힌트가 틀리면(ownerOf 다름) 창 읽기로 떨어진다", async () => {
    // 오래된 등록: 창 상한(400창)보다 먼 블록이라 창 읽기로는 못 찾는다
    const w = world({ owners: { "3": WALLET }, regs: { "3": 1_100n }, head: 10_000_000n, created: 1_000n });
    await expect(w.reader.identity.agentIds(WALLET)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    const fresh = world({ owners: { "3": WALLET }, regs: { "3": 1_100n }, head: 10_000_000n, created: 1_000n });
    expect(await fresh.reader.identity.agentIds(WALLET, [3n])).toEqual([3n]);
    expect(count(fresh.calls, "eth_getLogs")).toBe(0);
    // 힌트가 다른 지갑 것이면 믿지 않는다: 창 읽기로 가고 거기서 상한에 걸려 닫힌 실패
    const wrong = world({ owners: { "3": OTHER, "4": WALLET }, regs: { "4": 1_100n }, head: 10_000_000n, created: 1_000n });
    await expect(wrong.reader.identity.agentIds(WALLET, [3n])).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(count(wrong.calls, "eth_getLogs")).toBe(IDENTITY_MAX_WINDOWS);
    // 가까운 등록이면 힌트가 틀려도 창 읽기로 제대로 찾는다
    const near = world({ owners: { "3": OTHER, "4": WALLET }, regs: { "4": HEAD - 10n } });
    expect(await near.reader.identity.agentIds(WALLET, [3n])).toEqual([4n]);
  });

  it("캐시한 id가 다른 지갑으로 넘어가면 믿지 않는다 (ownerOf 확인), 개수가 안 맞으면 SERVICE_UNAVAILABLE", async () => {
    const owners: Record<string, Address> = { "3": WALLET };
    const w = world({ owners, regs: { "3": 50_000n } });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([3n]);
    owners["3"] = OTHER; // 넘겨 줌, 이제 balanceOf 0
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([]);
    owners["9"] = WALLET; // 넘겨받음: Registered 로그에는 없다
    await expect(w.reader.identity.agentIds(WALLET)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("1개 중 0개") });
  });

  it("balanceOf가 로그보다 많으면 (넘겨받은 신분증) 끝까지 읽고 빈 목록으로 어림하지 않고 실패한다", async () => {
    const w = world({ owners: { "5": WALLET, "6": WALLET }, regs: { "5": 60_000n }, created: 55_000n });
    await expect(w.reader.identity.agentIds(WALLET)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("2개 중 1개") });
  });

  it("RPC 오류는 빈 목록이 아니라 그대로 오류 (register를 두 번 부르지 않게)", async () => {
    const w = world({ owners: { "5": WALLET }, regs: { "5": 60_000n }, logsFail: true });
    await expect(w.reader.identity.agentIds(WALLET)).rejects.toThrow();
  });

  it("한 번의 읽기는 같은 블록에 고정된다: head를 한 번만 읽고 balanceOf, ownerOf, getLogs가 그 블록을 쓴다 (도중에 새 블록이 와도)", async () => {
    const w = world({ owners: { "1": WALLET }, regs: { "1": 2_500n }, created: 2_000n, drift: true });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([1n]);
    expect(count(w.calls, "eth_blockNumber")).toBe(1);
    const head = "0x" + HEAD.toString(16);
    for (const c of w.calls.filter((c) => c.method === "eth_call")) expect(c.params[1]).toBe(head);
    for (const c of w.calls.filter((c) => c.method === "eth_getLogs")) expect(BigInt((c.params[0] as { toBlock: string }).toBlock)).toBeLessThanOrEqual(HEAD);
    for (const c of w.calls.filter((c) => c.method === "eth_getCode")) expect(BigInt(c.params[1] as string)).toBeLessThanOrEqual(HEAD);
  });

  it("ownerOf가 순간 RPC 오류면 이 지갑 것이 아니라고 보지 않고 SERVICE_UNAVAILABLE (없는 토큰 revert와 다르다)", async () => {
    const w = world({ owners: { "3": WALLET }, regs: { "3": 50_000n }, ownerOfFails: true });
    await expect(w.reader.identity.agentIds(WALLET, [3n])).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    // revert(없는 토큰)는 아닌 것으로 본다: 힌트 99는 없는 id
    const ok = world({ owners: { "3": WALLET }, regs: { "3": HEAD - 5n } });
    expect(await ok.reader.identity.agentIds(WALLET, [99n])).toEqual([3n]);
  });

  it("head와 시작 블록 사이가 창 하나보다 작으면 창 하나로 끝낸다", async () => {
    const head = BigInt(FROM) + 500n;
    const w = world({ owners: { "1": WALLET }, regs: { "1": BigInt(FROM) + 100n }, head, created: BigInt(FROM) + 50n });
    expect(await w.reader.identity.agentIds(WALLET)).toEqual([1n]);
    expect(w.windows).toEqual([[BigInt(FROM), head]]);
    const none = world({ owners: { "1": WALLET, "2": WALLET }, regs: { "1": BigInt(FROM) + 100n }, head, created: BigInt(FROM) + 50n });
    await expect(none.reader.identity.agentIds(WALLET)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("2개 중 1개") });
  });

  it("창 수 상한을 넘으면 SERVICE_UNAVAILABLE", async () => {
    const head = 10_000_000n;
    const w = world({ owners: { "5": WALLET }, regs: {}, head, created: 1_000n });
    await expect(w.reader.identity.agentIds(WALLET)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining(String(IDENTITY_MAX_WINDOWS)) });
    expect(w.windows).toHaveLength(IDENTITY_MAX_WINDOWS);
  });
});
