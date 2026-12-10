import { Inject, Injectable } from "@nestjs/common";
import type { Address, ServiceId } from "@yongi/shared";
import { AppError, onchainServiceId } from "@yongi/shared";
import type { AbiEvent, Hex, Log, PublicClient, TransactionReceipt } from "viem";
import { BaseError, ContractFunctionRevertedError, decodeEventLog, decodeAbiParameters, defineChain, createPublicClient, TransactionReceiptNotFoundError } from "viem";
import { EAS_ABI, ERRAND_ROUTER_ABI, IDENTITY_REGISTRY_ABI, MARKET_ESCROW_ABI, REGISTERED_EVENT } from "./abi";
import { decodeChainError } from "./decode-chain-error";
import type { DecodedChainError } from "./decode-chain-error";
import { CHAIN_SETTINGS, CHAIN_TRANSPORT } from "./chain.tokens";
import type { ChainSettings } from "./chain.tokens";
import type { Transport } from "viem";

export type RouterServiceStatus = {
  active: boolean;
  enabled: boolean;
  perTxCap: bigint;
  periodLimit: bigint;
  windowSec: number;
  expiresAtMs: number;
  used: bigint;
  resetAtMs: number;
};

export type RouterPayment = {
  payer: Address;
  serviceId: Hex;
  payee: Address;
  amount: bigint;
  paidAtMs: number;
  status: "none" | "paid" | "refunded";
  quoteHash: Hex;
};

export type RouterLogName = "ErrandPaid" | "ErrandRefunded" | "ServiceLimitSet" | "Paused" | "Enrolled";
export type RouterLog = { name: RouterLogName; args: Record<string, unknown>; txHash: Hex; logIndex: number; blockNumber: bigint };

export type SimulatedCall = { to: Address; data: Hex; value: bigint };
export type SimulateResult = { ok: true } | { ok: false; error: DecodedChainError };


/** 한 번에 읽는 블록 수 상한 (RPC 범위 제한). `router.logs`는 이보다 넓은 범위를 이 크기로 쪼개 읽는다 (인덱서, 판정이 같은 상한을 쓴다). */
export const MAX_LOG_BLOCK_RANGE = 2_000n;

/**
 * 8004 `Registered` 로그를 한 번에 읽는 블록 수. 마루 테스트넷 RPC는 getLogs 범위가 10,000 블록(to - from)을 넘으면 거절한다.
 * (확인: RPC, to - from이 10000이면 통과, 10001이면 "maximum [from, to] blocks distance: 10000", 2026-12-04). 이 창은 to - from이 9999라 여유가 있다.
 */
export const IDENTITY_LOG_WINDOW = 10_000n;
/** 한 번의 agentIds 읽기가 훑는 창 수 상한 (넘으면 추측하지 않고 SERVICE_UNAVAILABLE). 400창은 400만 블록, 마루 약 46일치. */
export const IDENTITY_MAX_WINDOWS = 400;

const PAYMENT_STATUS = ["none", "paid", "refunded"] as const;
const sortLogs = (logs: RouterLog[]): RouterLog[] => logs.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));
const secToMs = (sec: bigint): number => Number(sec) * 1000;

/**
 * 체인 읽기 (viem). 읽기만 한다: 서명도 전송도 없다 (Y-04, 서버 지갑 키 없음). 금액은 aokrw bigint, 시각은 ms.
 * 설정(주소, chainId)은 shared config에서만 온다.
 */
@Injectable()
export class ChainReader {
  private readonly client: PublicClient;
  /** 지갑별로 이미 확인한 8004 agent id (메모리 캐시). 쓸 때마다 ownerOf로 다시 확인하니 틀린 값이 남아도 믿지 않는다. */
  private readonly knownAgentIds = new Map<string, bigint[]>();
  /** 지갑별 첫 코드 블록 (지갑이 만들어진 블록). 한 번 찾으면 바뀌지 않는다. */
  private readonly walletFirstBlock = new Map<string, bigint>();

  constructor(
    @Inject(CHAIN_SETTINGS) private readonly settings: ChainSettings,
    @Inject(CHAIN_TRANSPORT) transport: Transport,
  ) {
    const { config } = settings;
    this.client = createPublicClient({
      chain: defineChain({
        id: config.chainId,
        name: config.name,
        nativeCurrency: { name: config.nativeDenom, symbol: config.nativeDenom, decimals: config.decimals },
        rpcUrls: { default: { http: [config.rpcUrl] } },
      }),
      transport,
    });
  }

  /** ErrandRouter 주소. 배포 전(1a)에는 설정 없음 오류로 실패한다 (조용히 다른 값으로 바꾸지 않는다). */
  routerAddress(): Address {
    const address = this.settings.errandRouter;
    if (address === undefined) throw new AppError("INTERNAL", "설정 없음: ErrandRouter 배포 주소 (packages/shared config deployments)");
    return address;
  }

  /** 8004 `Registered` 로그를 읽기 시작할 블록. 0부터 훑지 않는다 (설정에 없으면 설정 없음 오류). */
  identityFromBlock(): bigint {
    const block = this.settings.config.identityRegistryFromBlock;
    if (block === null) throw new AppError("INTERNAL", "설정 없음: 8004 레지스트리 시작 블록 (packages/shared config chain identityRegistryFromBlock, 마루 확인 필요)");
    return BigInt(block);
  }

  /** ERC-8004 IdentityRegistry 주소 (shared config). 깨우기 호출의 받는 곳. */
  identityRegistryAddress(): Address {
    return this.settings.config.contracts.identityRegistry;
  }

  /** 파우치 4337 EntryPoint 주소 (shared config). UserOperationEvent를 낸 컨트랙트를 가려내는 데 쓴다. */
  entryPointAddress(): Address {
    return this.settings.config.contracts.entryPoint;
  }

  /** ErrandRouter 로그를 읽기 시작할 블록 (배포 블록). 0부터 훑지 않는다: 설정에 없으면 설정 없음 오류. */
  routerFromBlock(): bigint {
    const block = this.settings.routerFromBlock;
    if (block === undefined) throw new AppError("INTERNAL", "설정 없음: ErrandRouter 배포 블록 (packages/shared config deployments blocks.errandRouter)");
    return block;
  }

  async balance(address: Address): Promise<bigint> {
    return this.client.getBalance({ address });
  }

  async latestBlock(): Promise<{ number: bigint; timestampMs: number }> {
    const block = await this.client.getBlock();
    return { number: block.number, timestampMs: secToMs(block.timestamp) };
  }

  /** 그 번호 블록의 시각 (환불처럼 기록에 시각이 없는 것의 시간 글). */
  async blockTimestampMs(blockNumber: bigint): Promise<number> {
    const block = await this.client.getBlock({ blockNumber });
    return secToMs(block.timestamp);
  }

  async receipt(txHash: Hex): Promise<TransactionReceipt | null> {
    try {
      return await this.client.getTransactionReceipt({ hash: txHash });
    } catch (e) {
      if (e instanceof TransactionReceiptNotFoundError) return null;
      throw e;
    }
  }

  /** 중고 에스크로 주소 (배포 결과 파일). 없으면 설정 없음 오류. */
  marketEscrowAddress(): Address {
    const address = this.settings.marketEscrow;
    if (address === undefined) throw new AppError("INTERNAL", "에스크로 배포 주소가 없다 (배포 결과 파일)");
    return address;
  }

  /** MarketEscrow 읽기. 상태 숫자: 0 없음, 1 Funded, 2 Shipped, 3 Received, 4 Disputed, 5 Released, 6 Refunded (escrow.md). */
  readonly escrow = {
    deal: async (errandRef: Hex): Promise<{ status: number; seller: Address; amount: bigint; shipByMs: number }> => {
      const [seller, amount, shipBy, , , status] = await this.client.readContract({
        address: this.marketEscrowAddress(),
        abi: MARKET_ESCROW_ABI,
        functionName: "deals",
        args: [errandRef],
      });
      return { status, seller, amount, shipByMs: secToMs(shipBy) };
    },
    /**
     * 배포된 에스크로가 "못 만났어"(reschedule, cancelBySeller)를 아는가: 새 상수 MAX_RESCHEDULES()를 읽어 본다. 읽히면 true (한 번 읽으면 기억한다).
     * 옛 컨트랙트라 함수가 없으면 false (사용자 동작을 보내기 전에 막는다). 연결 문제 같은 그 밖의 오류는 그대로 던진다.
     */
    supportsNotMet: async (): Promise<boolean> => {
      if (this.notMetSupported) return true;
      try {
        await this.client.readContract({ address: this.marketEscrowAddress(), abi: MARKET_ESCROW_ABI, functionName: "MAX_RESCHEDULES" });
        this.notMetSupported = true;
        return true;
      } catch (error) {
        if (error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionRevertedError || (e as { name?: string }).name === "ContractFunctionZeroDataError") !== null) return false;
        throw error;
      }
    },
    /**
     * 이 거래가 판매자가 접어서(CancelledBySeller) 환불됐나: 최근 `lookbackBlocks` 블록의 로그를 본다. 찾으면 true, 그 범위에 없으면 false, 읽지 못하면 undefined (호출한 쪽이 다른 근거로 정한다).
     * 환불 사유를 DB 표시 두 개(노쇼, 판매자 접기)가 겹쳐 가를 수 없을 때만 부른다.
     */
    cancelledBySeller: async (errandRef: Hex, lookbackBlocks = 20_000n): Promise<boolean | undefined> => {
      try {
        const latest = await this.client.getBlockNumber();
        const floor = latest > lookbackBlocks ? latest - lookbackBlocks : 0n;
        for (let to = latest; to >= floor; to -= MAX_LOG_BLOCK_RANGE) {
          const from = to > MAX_LOG_BLOCK_RANGE + floor ? to - MAX_LOG_BLOCK_RANGE + 1n : floor;
          const logs = await this.client.getContractEvents({ address: this.marketEscrowAddress(), abi: MARKET_ESCROW_ABI, eventName: "CancelledBySeller", args: { errandRef }, fromBlock: from, toBlock: to });
          if (logs.length > 0) return true;
          if (from === floor) break;
        }
        return false;
      } catch {
        return undefined;
      }
    },
  };
  private notMetSupported = false;

  readonly router = {
    serviceStatus: async (wallet: Address, serviceId: ServiceId): Promise<RouterServiceStatus> => {
      const r = await this.client.readContract({
        address: this.routerAddress(),
        abi: ERRAND_ROUTER_ABI,
        functionName: "serviceStatus",
        args: [wallet, onchainServiceId(serviceId)],
      });
      const [active, enabled, perTxCap, periodLimit, windowSec, expiresAt, used, resetAt] = r;
      return {
        active,
        enabled,
        perTxCap,
        periodLimit,
        windowSec: Number(windowSec),
        expiresAtMs: secToMs(expiresAt),
        used,
        resetAtMs: secToMs(resetAt),
      };
    },
    paused: async (wallet: Address): Promise<boolean> =>
      this.client.readContract({ address: this.routerAddress(), abi: ERRAND_ROUTER_ABI, functionName: "paused", args: [wallet] }),
    enrolled: async (wallet: Address): Promise<boolean> =>
      this.client.readContract({ address: this.routerAddress(), abi: ERRAND_ROUTER_ABI, functionName: "enrolled", args: [wallet] }),
    payment: async (errandRef: Hex): Promise<RouterPayment> => {
      const [payer, serviceId, payee, amount, paidAt, status, quoteHash] = await this.client.readContract({
        address: this.routerAddress(),
        abi: ERRAND_ROUTER_ABI,
        functionName: "payments",
        args: [errandRef],
      });
      return { payer, serviceId, payee, amount, paidAtMs: secToMs(paidAt), status: PAYMENT_STATUS[status] ?? "none", quoteHash };
    },
    /**
     * ErrandRouter 이벤트를 이름과 인자, txHash, logIndex로 푼 것 (indexer, payment, wallet).
     * `errandRef`, `wallet`은 indexed 인자라 노드에서 걸러 온다 (그 칸이 없는 이벤트는 건너뛴다). `names`로 이벤트를 좁힌다.
     */
    logs: async (range: { fromBlock: bigint; toBlock: bigint; errandRef?: Hex; wallet?: Address; names?: readonly RouterLogName[] }): Promise<RouterLog[]> => {
      const found = new Map<string, RouterLog>();
      for (let from = range.fromBlock; from <= range.toBlock; from += MAX_LOG_BLOCK_RANGE) {
        const to = from + MAX_LOG_BLOCK_RANGE - 1n < range.toBlock ? from + MAX_LOG_BLOCK_RANGE - 1n : range.toBlock;
        for (const log of await this.routerLogsIn({ ...range, fromBlock: from, toBlock: to })) found.set(log.txHash + ":" + log.logIndex, log);
      }
      return sortLogs([...found.values()]);
    },
    /** 거래 하나의 영수증 안 ErrandRouter 로그 (거래 해시를 알 때 범위를 훑지 않고 찾는다). 영수증이 없으면 빈 목록. */
    txLogs: async (txHash: Hex): Promise<RouterLog[]> => {
      const receipt = await this.receipt(txHash);
      if (receipt === null) return [];
      const router = this.routerAddress().toLowerCase();
      const out: RouterLog[] = [];
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== router) continue;
        try {
          const decoded = decodeEventLog({ abi: ERRAND_ROUTER_ABI, data: log.data, topics: log.topics });
          out.push({ name: decoded.eventName as RouterLogName, args: (decoded.args ?? {}) as Record<string, unknown>, txHash, logIndex: log.logIndex, blockNumber: receipt.blockNumber });
        } catch {
          // 다른 이벤트
        }
      }
      return out;
    },
  };

  readonly identity = {
    /**
     * 이 지갑이 지금 가진 8004 agent id (둘 이상일 수 있다). 모르겠으면 빈 목록이 아니라 오류다: 빈 목록은 register를 한 번 더 부르게 한다.
     * 1. ERC-721 balanceOf가 0이면 없다 (getLogs 없음).
     * 2. 힌트(`hint`, agents 행의 agentIds)와 캐시한 id 중 이 지갑 것이 모두 확인되고 개수가 balanceOf와 같으면 그대로 (서버를 재시작해 메모리가 비어도 DB 행이 시드가 된다).
     * 3. 아니면 최신 블록부터 거꾸로 IDENTITY_LOG_WINDOW 블록씩 `Registered`(owner 필터)를 읽어, 지금 이 지갑 것인 id가 balanceOf만큼 모이면 멈춘다.
     *    아래쪽 끝은 지갑이 만들어진 블록 (그 전에는 등록할 수 없다. 4337은 만들기와 등록이 같은 블록일 수 있어 그 블록을 포함한다).
     * 4. 끝까지 읽고도 개수가 안 맞으면 (id를 넘겨받았거나 창 상한) 추측하지 않고 SERVICE_UNAVAILABLE.
     */
    agentIds: async (wallet: Address, hint: readonly bigint[] = []): Promise<bigint[]> => {
      try {
        return await this.readAgentIds(wallet, hint);
      } catch (e) {
        if (e instanceof AppError) throw e;
        // RPC, 네트워크 오류: 빈 목록으로 어림하지 않는다 (register를 두 번 부르게 된다)
        throw new AppError("SERVICE_UNAVAILABLE", "용이 신분증을 확인하지 못했다: 체인을 읽지 못했다");
      }
    },
    /** `TransferLimit` 메타데이터 (abi.encode uint256). 없으면 null. */
    transferLimit: async (agentId: bigint): Promise<bigint | null> => {
      const value = await this.client.readContract({
        address: this.settings.config.contracts.identityRegistry,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: "getMetadata",
        args: [agentId, "TransferLimit"],
      });
      if (value === "0x") return null;
      const [limit] = decodeAbiParameters([{ type: "uint256" }], value);
      return limit;
    },
  };

  readonly eas = {
    /**
     * 고정해 둔 스키마와 발행자 (shared 설정). 없으면 본인 인증 확인은 거절한다: 아무 스키마, 아무 발행자의 attestation이나 믿지 않는다 (Q-11).
     * 가장 가까운 코드로 SERVICE_UNAVAILABLE (errors.md에 새 코드를 만들지 않는다).
     */
    pinned: (): { address: Address; schema: Hex; attester: Address } => {
      const eas = this.settings.eas;
      if (eas === undefined) throw new AppError("SERVICE_UNAVAILABLE", "본인 인증을 아직 확인할 수 없다: EAS 주소, 스키마, 발행자가 설정에 없다 (Q-11)");
      return eas;
    },
    /** 본인 인증 attestation (identity). 설정이 없으면 거절한다. */
    attestation: async (uid: Hex): Promise<{ recipient: Address; schema: Hex; attester: Address; revoked: boolean; expiresAtMs: number | null } | null> => {
      const { address } = this.eas.pinned();
      const a = await this.client.readContract({ address, abi: EAS_ABI, functionName: "getAttestation", args: [uid] });
      if (a.time === 0n) return null;
      return {
        recipient: a.recipient,
        schema: a.schema,
        attester: a.attester,
        revoked: a.revocationTime !== 0n,
        expiresAtMs: a.expirationTime === 0n ? null : secToMs(a.expirationTime),
      };
    },
  };

  decodeChainError = decodeChainError;

  /** `identity.agentIds`의 본문. 한 번의 읽기 안의 모든 호출을 같은 블록(head)에 고정한다. */
  private async readAgentIds(wallet: Address, hint: readonly bigint[]): Promise<bigint[]> {
    const registry = this.settings.config.contracts.identityRegistry;
    const key = wallet.toLowerCase();
    const unsure = (why: string): AppError => new AppError("SERVICE_UNAVAILABLE", "용이 신분증을 확인하지 못했다: " + why);
    const floor = this.identityFromBlock();
    // 이 읽기의 모든 호출(balanceOf, ownerOf, getLogs, getCode)을 같은 블록에 고정한다: 읽는 도중 새 등록이 끼어도 개수 판정이 섞이지 않는다
    const head = await this.client.getBlockNumber();
    const balance = await this.client.readContract({ address: registry, abi: IDENTITY_REGISTRY_ABI, functionName: "balanceOf", args: [wallet], blockNumber: head });
    if (balance === 0n) {
      this.knownAgentIds.delete(key);
      return [];
    }
    const owned = async (ids: readonly bigint[]): Promise<bigint[]> => {
      const out: bigint[] = [];
      for (const id of ids) {
        let owner: Address | null = null;
        try {
          owner = await this.client.readContract({ address: registry, abi: IDENTITY_REGISTRY_ABI, functionName: "ownerOf", args: [id], blockNumber: head });
        } catch (e) {
          // 없는 토큰(컨트랙트 revert)만 "이 지갑 것이 아님". RPC, 네트워크 오류는 그대로 던진다
          if (!(e instanceof BaseError) || e.walk((x) => x instanceof ContractFunctionRevertedError) === null) throw e;
        }
        if (owner !== null && owner.toLowerCase() === key) out.push(id);
      }
      return out;
    };
    // 힌트(DB 캐시 행)와 메모리 캐시는 시작점일 뿐 믿지 않는다: 둘 다 ownerOf로 이 지갑 것인지 다시 확인한다
    const seed = [...new Set([...hint, ...(this.knownAgentIds.get(key) ?? [])])];
    const found = new Set<bigint>(await owned(seed));
    if (BigInt(found.size) === balance) return this.rememberAgentIds(key, found);

    let bottom = floor;
    let bottomKnown = false;
    let to = head;
    for (let windows = 0; to >= bottom; windows++) {
      if (windows >= IDENTITY_MAX_WINDOWS) throw unsure("훑을 블록이 너무 많다 (" + IDENTITY_MAX_WINDOWS + "창)");
      if (windows === 1 && !bottomKnown) {
        // 첫 창에 다 없으면 그제야 지갑이 만들어진 블록을 찾아 아래쪽 끝을 올린다 (이진 탐색, eth_getCode)
        bottom = await this.firstCodeBlock(wallet, floor, head);
        bottomKnown = true;
        if (to < bottom) break;
      }
      const from = to - IDENTITY_LOG_WINDOW + 1n > bottom ? to - IDENTITY_LOG_WINDOW + 1n : bottom;
      const logs = await this.client.getLogs({ address: registry, event: REGISTERED_EVENT, args: { owner: wallet }, fromBlock: from, toBlock: to });
      const ids: bigint[] = [];
      for (const log of logs) if (typeof log.args.agentId === "bigint" && !found.has(log.args.agentId)) ids.push(log.args.agentId);
      for (const id of await owned(ids)) found.add(id);
      if (BigInt(found.size) === balance) return this.rememberAgentIds(key, found);
      if (from === bottom) break;
      to = from - 1n;
    }
    throw unsure("지갑이 가진 신분증 " + balance + "개 중 " + found.size + "개만 찾았다 (다른 지갑에서 넘겨받았을 수 있다)");
    
  }

  private rememberAgentIds(key: string, ids: Set<bigint>): bigint[] {
    const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    this.knownAgentIds.set(key, sorted);
    return [...sorted];
  }

  /** 지갑에 코드가 처음 생긴 블록 (이진 탐색). [floor, head] 어디에도 코드가 없으면 head + 1 (아직 없다). */
  private async firstCodeBlock(wallet: Address, floor: bigint, head: bigint): Promise<bigint> {
    const cached = this.walletFirstBlock.get(wallet.toLowerCase());
    if (cached !== undefined) return cached;
    const has = async (blockNumber: bigint): Promise<boolean> => {
      const code = await this.client.getCode({ address: wallet, blockNumber });
      return code !== undefined && code !== "0x";
    };
    if (!(await has(head))) return head + 1n;
    let lo = floor;
    let hi = head;
    while (lo < hi) {
      const mid = lo + (hi - lo) / 2n;
      if (await has(mid)) hi = mid;
      else lo = mid + 1n;
    }
    this.walletFirstBlock.set(wallet.toLowerCase(), lo);
    return lo;
  }

  /** 범위 하나(상한 이내)의 로그. */
  private async routerLogsIn(range: { fromBlock: bigint; toBlock: bigint; errandRef?: Hex; wallet?: Address; names?: readonly RouterLogName[] }): Promise<RouterLog[]> {
    const events = (ERRAND_ROUTER_ABI.filter((i) => i.type === "event") as readonly AbiEvent[]).filter(
      (e) => range.names === undefined || range.names.includes(e.name as RouterLogName),
    );
    const found: RouterLog[] = [];
    for (const event of events) {
      const indexed = (name: string): boolean => event.inputs.some((i) => i.name === name && i.indexed === true);
      const args: Record<string, unknown> = {};
      if (range.errandRef !== undefined) {
        if (!indexed("errandRef")) continue;
        args["errandRef"] = range.errandRef;
      }
      if (range.wallet !== undefined) {
        const field = indexed("payer") ? "payer" : indexed("wallet") ? "wallet" : undefined;
        if (field === undefined) continue;
        args[field] = range.wallet;
      }
      const raw = (await this.client.getLogs({
        address: this.routerAddress(),
        event,
        args: args as never,
        fromBlock: range.fromBlock,
        toBlock: range.toBlock,
      })) as Log[];
      for (const log of raw) {
        if (log.transactionHash === null || log.logIndex === null || log.blockNumber === null) continue;
        let decoded;
        try {
          decoded = decodeEventLog({ abi: ERRAND_ROUTER_ABI, data: log.data, topics: log.topics });
        } catch {
          continue;
        }
        if (decoded.eventName !== event.name) continue;
        found.push({
          name: event.name as RouterLogName,
          args: (decoded.args ?? {}) as Record<string, unknown>,
          txHash: log.transactionHash,
          logIndex: log.logIndex,
          blockNumber: log.blockNumber,
        });
      }
    }
    return found;
  }

  /**
   * dry run: 각 호출을 `from` 지갑으로 eth_call 한다. 되돌림이면 이름을 풀어 돌려준다 (결제 전 검사, 보내지 않는다).
   * 서버는 서명도 전송도 하지 않는다.
   */
  async simulate(calls: readonly SimulatedCall[], from: Address): Promise<SimulateResult> {
    for (const call of calls) {
      try {
        await this.client.call({ account: from, to: call.to, data: call.data, value: call.value });
      } catch (e) {
        return { ok: false, error: decodeChainError(e) };
      }
    }
    return { ok: true };
  }
}
