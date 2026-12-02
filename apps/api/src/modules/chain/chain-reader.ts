import { Inject, Injectable } from "@nestjs/common";
import type { Address, ServiceId } from "@yongi/shared";
import { AppError, onchainServiceId } from "@yongi/shared";
import type { AbiEvent, Hex, Log, PublicClient, TransactionReceipt } from "viem";
import { decodeEventLog, decodeAbiParameters, defineChain, createPublicClient, TransactionReceiptNotFoundError } from "viem";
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
  };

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
    /** 8004 `Registered` 로그에서 이 지갑의 agent id (둘 이상일 수 있다). */
    agentIds: async (wallet: Address): Promise<bigint[]> => {
      const logs = await this.client.getLogs({
        address: this.settings.config.contracts.identityRegistry,
        event: REGISTERED_EVENT,
        args: { owner: wallet },
        fromBlock: this.identityFromBlock(),
      });
      const ids: bigint[] = [];
      for (const log of logs) ids.push(log.args.agentId as bigint);
      return ids;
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
