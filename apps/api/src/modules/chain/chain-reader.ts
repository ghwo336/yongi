import { Inject, Injectable } from "@nestjs/common";
import type { Address, ServiceId } from "@yongi/shared";
import { AppError } from "@yongi/shared";
import type { Hex, PublicClient, TransactionReceipt } from "viem";
import { decodeEventLog, decodeAbiParameters, defineChain, createPublicClient, keccak256, toBytes, TransactionReceiptNotFoundError } from "viem";
import { EAS_ABI, ERRAND_ROUTER_ABI, IDENTITY_REGISTRY_ABI, REGISTERED_EVENT } from "./abi";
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

/** 서비스 id → 체인 id: `keccak256(toBytes(id))` (chain.md). */
export function onchainServiceId(id: ServiceId | string): Hex {
  return keccak256(toBytes(id));
}

const PAYMENT_STATUS = ["none", "paid", "refunded"] as const;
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

  async balance(address: Address): Promise<bigint> {
    return this.client.getBalance({ address });
  }

  async latestBlock(): Promise<{ number: bigint; timestampMs: number }> {
    const block = await this.client.getBlock();
    return { number: block.number, timestampMs: secToMs(block.timestamp) };
  }

  async receipt(txHash: Hex): Promise<TransactionReceipt | null> {
    try {
      return await this.client.getTransactionReceipt({ hash: txHash });
    } catch (e) {
      if (e instanceof TransactionReceiptNotFoundError) return null;
      throw e;
    }
  }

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
    /** ErrandRouter 이벤트를 이름과 인자, txHash, logIndex로 푼 것 (indexer, payment, wallet). */
    logs: async (range: { fromBlock: bigint; toBlock: bigint; errandRef?: Hex; wallet?: Address }): Promise<RouterLog[]> => {
      const raw = await this.client.getLogs({
        address: this.routerAddress(),
        fromBlock: range.fromBlock,
        toBlock: range.toBlock,
      });
      const out: RouterLog[] = [];
      for (const log of raw) {
        if (log.transactionHash === null || log.logIndex === null) continue;
        let decoded;
        try {
          decoded = decodeEventLog({ abi: ERRAND_ROUTER_ABI, data: log.data, topics: log.topics });
        } catch {
          continue;
        }
        const args = (decoded.args ?? {}) as Record<string, unknown>;
        if (range.errandRef !== undefined && args["errandRef"] !== range.errandRef) continue;
        const owner = args["payer"] ?? args["wallet"];
        if (range.wallet !== undefined && String(owner).toLowerCase() !== range.wallet.toLowerCase()) continue;
        out.push({
          name: decoded.eventName as RouterLogName,
          args,
          txHash: log.transactionHash,
          logIndex: log.logIndex,
          blockNumber: log.blockNumber,
        });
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
        fromBlock: 0n,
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
    /** 본인 인증 attestation (identity). EAS 주소가 설정에 없으면 설정 없음 오류 (Q-11). */
    attestation: async (uid: Hex): Promise<{ recipient: Address; schema: Hex; revoked: boolean; expiresAtMs: number | null } | null> => {
      const address = this.settings.eas;
      if (address === undefined) throw new AppError("INTERNAL", "설정 없음: EAS 주소 (Q-11, packages/shared config)");
      const a = await this.client.readContract({ address, abi: EAS_ABI, functionName: "getAttestation", args: [uid] });
      if (a.time === 0n) return null;
      return {
        recipient: a.recipient,
        schema: a.schema,
        revoked: a.revocationTime !== 0n,
        expiresAtMs: a.expirationTime === 0n ? null : secToMs(a.expirationTime),
      };
    },
  };

  decodeChainError = decodeChainError;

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
