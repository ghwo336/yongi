import { Inject, Injectable, Optional } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { AppError } from "@yongi/shared";
import type { Hex, PublicClient, Transport } from "viem";
import { createPublicClient, defineChain } from "viem";
import { createWalletClient } from "viem"; // verify-allow: R2 중고 에스크로 운영자 키로 보내는 유일한 곳 (Y-17, 이 파일 하나)
import { privateKeyToAccount } from "viem/accounts"; // verify-allow: R2 중고 에스크로 운영자 키 (Y-17, 이 파일 하나)
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { CHAIN_SETTINGS, CHAIN_TRANSPORT } from "../chain/chain.tokens";
import type { ChainSettings } from "../chain/chain.tokens";
import { decodeChainError } from "../chain/decode-chain-error";
import { EscrowUnknownError, encodeEscrowCall } from "./escrow-port";
import type { EscrowCall, EscrowPort } from "./escrow-port";

/** 설정이 없을 때 로그에 남기는 이름 (값이 아니다). */
const KEY_NAME = "ESCROW_OPERATOR_PRIVATE_KEY"; // verify-allow: R2 환경 변수 이름 (값 아님)

/**
 * 에스크로 운영자 (Y-17, 테스트넷 전용). 운영자 키는 환경에서만 오고(config) 로그, DB, 응답에 나가지 않는다.
 * 서버가 체인에 서명해 보내는 곳은 이 클래스의 `send` 하나다 (CLAUDE.md 2의 좁은 예외: 사용자 돈이 아니라 에스크로 방향 표시).
 * 받는 곳은 설정한 에스크로 주소 하나로 고정되고, 보내는 데이터는 `encodeEscrowCall`이 만든 에스크로 함수 아홉뿐이다 (reschedule, cancelBySeller 포함).
 */
@Injectable()
export class EscrowOperator implements EscrowPort {
  private readonly publicClient: PublicClient;
  private readonly chain;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CHAIN_SETTINGS) private readonly settings: ChainSettings,
    @Inject(CHAIN_TRANSPORT) private readonly transport: Transport,
    @Optional() @Inject(DB) private readonly db?: Db,
  ) {
    const c = settings.config;
    this.chain = defineChain({ id: c.chainId, name: c.name, nativeCurrency: { name: c.nativeDenom, symbol: "OKRW", decimals: 18 }, rpcUrls: { default: { http: [c.rpcUrl] } } });
    this.publicClient = createPublicClient({ chain: this.chain, transport });
  }

  /** 영수증을 기다리는 시간. 넘으면 결과를 알 수 없음으로 본다 (시험이 줄인다). */
  static receiptTimeoutMs = 60_000;

  /** 운영자 계정 하나로 보내므로 보내기를 한 줄로 세운다 (nonce가 겹치지 않게). 앞 호출이 실패해도 다음은 이어서 간다. */
  private tail: Promise<unknown> = Promise.resolve();

  send(call: EscrowCall): Promise<Hex> {
    const run = this.tail.then(
      () => this.sendNow(call),
      () => this.sendNow(call),
    );
    this.tail = run.catch(() => undefined);
    return run;
  }

  /**
   * 운영자 계정은 api와 워커 두 프로세스가 함께 쓴다. 프로세스 안의 줄(tail)만으로는 nonce가 겹치므로
   * nonce를 읽고 보내고 영수증을 받을 때까지 Postgres 어드바이저리 락 하나를 쥔다 (트랜잭션이 끝나면 풀린다).
   * DB가 없는 시험 구성은 프로세스 안의 줄만 쓴다.
   */
  private async sendNow(call: EscrowCall): Promise<Hex> {
    const db = this.db;
    if (db === undefined) return await this.sendLocked(call, () => undefined);
    let broadcast: Hex | undefined;
    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('yongi.market.escrow-operator'))`);
        return await this.sendLocked(call, (hash) => {
          broadcast = hash;
        });
      });
    } catch (error) {
      // 보낸 뒤에 트랜잭션을 끝내다(커밋) 실패했다: 거래는 이미 올라갔을 수 있다. 일반 DB 오류로 두면 호출한 쪽이 실패로 알고 다시 보낸다. 알 수 없음으로 올린다.
      if (broadcast !== undefined && !(error instanceof AppError) && !(error instanceof EscrowUnknownError)) throw new EscrowUnknownError(call.fn, broadcast);
      throw error;
    }
  }

  private async sendLocked(call: EscrowCall, onBroadcast: (hash: Hex) => void): Promise<Hex> {
    const to = this.settings.marketEscrow;
    if (to === undefined) throw new AppError("INTERNAL", "에스크로 배포 주소가 없다 (배포 결과 파일)");
    const keyValue = this.config.escrowOperatorKey;
    if (keyValue === undefined) throw new AppError("INTERNAL", "설정 없음: " + KEY_NAME);
    const account = privateKeyToAccount(keyValue as Hex); // verify-allow: R2 에스크로 운영자 계정
    const wallet = createWalletClient({ account, chain: this.chain, transport: this.transport }); // verify-allow: R2 에스크로 운영자 지갑 클라이언트
    const data = encodeEscrowCall(call);
    let hash: Hex;
    try {
      hash = await wallet.sendTransaction({ to, data }); // verify-allow: R2 서버의 유일한 체인 전송 (에스크로 고정 주소, 운영자 키)
    } catch (error) {
      throw this.asFailure(error, call.fn);
    }
    onBroadcast(hash);
    let receipt;
    try {
      receipt = await this.publicClient.waitForTransactionReceipt({ hash, timeout: EscrowOperator.receiptTimeoutMs });
    } catch {
      // 영수증을 못 받았다: 올라갔는지 모른다. 다시 보내지 않고 체인을 다시 읽어 맞춘다.
      throw new EscrowUnknownError(call.fn, hash);
    }
    if (receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) {
      // 같은 nonce를 다른 거래가 대신했다 (viem이 교체 영수증을 돌려준다). 내 호출이 올라간 것이 아니다: 대체 거래가 정확히 같은 호출일 때만 성공으로 본다.
      if (!(await this.isSameCall(receipt.transactionHash, to, data))) throw new EscrowUnknownError(call.fn, hash);
    }
    if (receipt.status !== "success") throw new AppError("INTERNAL", "에스크로 거래가 되돌려졌다: " + call.fn);
    return receipt.transactionHash; // 교체 거래가 같은 호출로 올라갔으면 올라간 거래의 해시
  }

  private async isSameCall(replacement: Hex, to: Hex, data: Hex): Promise<boolean> {
    try {
      const tx = await this.publicClient.getTransaction({ hash: replacement });
      return tx.to?.toLowerCase() === to.toLowerCase() && tx.input.toLowerCase() === data.toLowerCase() && tx.from.toLowerCase() === privateKeyToAccount(this.config.escrowOperatorKey as Hex).address.toLowerCase(); // verify-allow: R2 주소만 읽는다
    } catch {
      return false;
    }
  }

  /** 체인이 이름 있는 오류로 거절했으면 확실한 실패(AppError), 그 밖의 오류(연결, 시간 초과)는 알 수 없음이다. */
  private asFailure(error: unknown, fn: string): AppError | EscrowUnknownError {
    const decoded = decodeChainError(error);
    if (decoded.name !== null) return new AppError(decoded.code, "에스크로 " + decoded.name);
    return new EscrowUnknownError(fn);
  }
}
