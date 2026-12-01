import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { errandRefToBytes32, TESTNET } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { encodeAbiParameters, encodeEventTopics, keccak256, toBytes, zeroHash } from "viem";
import type { Hex } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { mockRpc } from "../../../test/mock-rpc";
import { uuidv7 } from "../../common/ids";
import { EVENTS } from "../../common/events";
import { ERRAND_ROUTER_ABI } from "../chain/abi";
import { ChainReader } from "../chain/chain-reader";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import type { JobsService } from "../jobs/jobs.service";
import { CURSOR_NAME, IndexerService, JOB_CHAIN_LOG, MAX_BLOCK_RANGE } from "./indexer.service";
import { IndexerRepository } from "./indexer.repository";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const PAYEE = "0x00000000000000000000000000000000000000d4" as Address;
const SVC = keccak256(toBytes("order-mock"));
const QUOTE = keccak256(toBytes("q"));
const WON = 10n ** 18n;

type RawLog = { address: Address; blockHash: Hex; blockNumber: Hex; logIndex: Hex; transactionHash: Hex; transactionIndex: Hex; removed: boolean; topics: Hex[]; data: Hex };
const hex = (n: number | bigint): Hex => ("0x" + n.toString(16)) as Hex;
const base = (block: number, logIndex: number, tx: string) => ({ address: ROUTER, blockHash: zeroHash, blockNumber: hex(block), logIndex: hex(logIndex), transactionHash: keccak256(toBytes(tx)), transactionIndex: hex(0), removed: false });

function paidLog(errandId: string, block: number, logIndex: number, tx: string): RawLog {
  return {
    ...base(block, logIndex, tx),
    topics: encodeEventTopics({ abi: ERRAND_ROUTER_ABI, eventName: "ErrandPaid", args: { errandRef: errandRefToBytes32(errandId), payer: WALLET, serviceId: SVC } }) as Hex[],
    data: encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "bytes32" }], [PAYEE, 9_500n * WON, QUOTE]),
  };
}
function refundedLog(errandId: string, block: number, logIndex: number, tx: string): RawLog {
  return {
    ...base(block, logIndex, tx),
    topics: encodeEventTopics({ abi: ERRAND_ROUTER_ABI, eventName: "ErrandRefunded", args: { errandRef: errandRefToBytes32(errandId), payer: WALLET } }) as Hex[],
    data: encodeAbiParameters([{ type: "uint256" }], [9_500n * WON]),
  };
}
function pausedLog(block: number, logIndex: number, paused: boolean): RawLog {
  return { ...base(block, logIndex, "paused-" + block), topics: encodeEventTopics({ abi: ERRAND_ROUTER_ABI, eventName: "Paused", args: { wallet: WALLET } }) as Hex[], data: encodeAbiParameters([{ type: "bool" }], [paused]) };
}

const blockResult = (n: number) => ({
  number: hex(n), hash: zeroHash, parentHash: zeroHash, timestamp: "0x65f1a2b0", transactions: [], gasLimit: "0x0", gasUsed: "0x0", miner: WALLET, nonce: "0x0000000000000000",
  difficulty: "0x0", totalDifficulty: "0x0", extraData: "0x", logsBloom: "0x" + "00".repeat(256), receiptsRoot: zeroHash, sha3Uncles: zeroHash, size: "0x0", stateRoot: zeroHash, transactionsRoot: zeroHash, uncles: [],
});

describe("IndexerService (실제 Postgres, 체인은 가짜 전송)", () => {
  let t: TestDb;
  let userId: string;
  let logs: RawLog[];
  let latest: number;
  let ranges: Array<{ from: bigint; to: bigint }>;
  let errands: ErrandsService;
  let events: EventEmitter2;
  const jobs = { register: vi.fn(), enqueue: vi.fn() };
  const clock = { nowMs: () => 9_000 };

  const make = (settings: { errandRouter?: Address; routerFromBlock?: bigint } = { errandRouter: ROUTER, routerFromBlock: 10n }) => {
    const chain = new ChainReader(
      { config: TESTNET, ...settings },
      mockRpc({
        eth_getBlockByNumber: () => blockResult(latest),
        eth_getLogs: (p) => {
          const f = p[0] as { fromBlock: Hex; toBlock: Hex; topics: Hex[] };
          ranges.push({ from: BigInt(f.fromBlock), to: BigInt(f.toBlock) });
          return logs.filter((l) => BigInt(l.blockNumber) >= BigInt(f.fromBlock) && BigInt(l.blockNumber) <= BigInt(f.toBlock) && l.topics[0] === f.topics[0]);
        },
      }),
    );
    return new IndexerService(chain, errands, jobs as unknown as JobsService, new IndexerRepository(t.db), events, clock);
  };

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    t = await createTestDb();
    userId = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });
  beforeEach(async () => {
    await t.pool.query("delete from chain_cursor");
    logs = [];
    latest = 100;
    ranges = [];
    events = new EventEmitter2();
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    jobs.register.mockReset();
    jobs.enqueue.mockReset().mockResolvedValue(true);
  });

  it("결제 로그를 읽어 그 심부름의 판정 작업을 키 txHash:logIndex로 넘긴다, 커서는 확정 깊이까지", async () => {
    const id = await insertErrand(t.db, userId, { status: "running" });
    logs = [paidLog(id, 50, 2, "tx-1")];
    const result = await make().poll();
    expect(result).toMatchObject({ fromBlock: 10n, toBlock: 99n, logs: 1, enqueued: 1 });
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_CHAIN_LOG, keccak256(toBytes("tx-1")) + ":2", { errandId: id, kind: "paid" });
    expect(await new IndexerRepository(t.db).get(CURSOR_NAME)).toBe(99n);
  });

  it("다음 읽기는 커서 다음 블록부터: 이미 읽은 로그는 다시 읽지 않는다", async () => {
    const id = await insertErrand(t.db, userId, { status: "running" });
    logs = [paidLog(id, 50, 2, "tx-1")];
    const idx = make();
    await idx.poll();
    latest = 120;
    ranges = [];
    await idx.poll();
    expect(ranges.every((r) => r.from === 100n && r.to === 119n)).toBe(true);
    expect(jobs.enqueue).toHaveBeenCalledTimes(1);
  });

  it("같은 로그가 겹쳐 와도(두 번 읽음) 같은 키라 한 번만 넘기고, 같은 작업 키는 큐가 한 번만 받는다", async () => {
    const id = await insertErrand(t.db, userId, { status: "running" });
    logs = [paidLog(id, 50, 2, "tx-1"), paidLog(id, 50, 2, "tx-1")];
    const result = await make().poll();
    expect(result.enqueued).toBe(1);
  });

  it("커서가 뒤로 가지 않는다", async () => {
    const repo = new IndexerRepository(t.db);
    await repo.advance(CURSOR_NAME, 50n);
    await repo.advance(CURSOR_NAME, 30n);
    expect(await repo.get(CURSOR_NAME)).toBe(50n);
  });

  it("우리 심부름이 아닌 결제는 건너뛴다 (지어내지 않는다), 환불 로그는 환불 판정 작업", async () => {
    const mine = await insertErrand(t.db, userId, { status: "waiting_external" });
    logs = [paidLog(uuidv7(), 40, 0, "tx-other"), refundedLog(mine, 41, 0, "tx-refund")];
    const result = await make().poll();
    expect(result.enqueued).toBe(1);
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_CHAIN_LOG, keccak256(toBytes("tx-refund")) + ":0", { errandId: mine, kind: "refunded" });
  });

  it("멈춤 바뀜은 사건으로 알린다", async () => {
    const seen: unknown[] = [];
    events.on(EVENTS.chainPausedChanged, (e) => seen.push(e));
    logs = [pausedLog(60, 0, true)];
    await make().poll();
    expect(seen).toEqual([{ wallet: WALLET, paused: true }]);
  });

  it("한 번에 읽는 범위는 상한까지, 나머지는 다음 읽기", async () => {
    latest = 10_000;
    const idx = make({ errandRouter: ROUTER, routerFromBlock: 10n });
    const first = await idx.poll();
    expect(first.toBlock - first.fromBlock + 1n).toBe(MAX_BLOCK_RANGE);
    const second = await idx.poll();
    expect(second.fromBlock).toBe(first.toBlock + 1n);
  });

  it("체인 설정(배포 주소, 시작 블록)이 없으면 읽지 않고 분명히 거절한다, tick은 던지지 않고 다음 번을 건다", async () => {
    await expect(make({}).poll()).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(make({ errandRouter: ROUTER }).poll()).rejects.toThrow(/설정 없음/);
    expect(await make({}).tick()).toBeNull();
    expect(jobs.enqueue).toHaveBeenCalledWith("indexer.poll", "tick:4", {}, new Date(12_000));
  });
});
