import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import type { Hex, PublicClient, Transport } from "viem";
import { createPublicClient, defineChain } from "viem";
import { createWalletClient } from "viem"; // verify-allow: R2 중고 에스크로 운영자 키로 보내는 유일한 곳 (Y-17, 이 파일 하나)
import { privateKeyToAccount } from "viem/accounts"; // verify-allow: R2 중고 에스크로 운영자 키 (Y-17, 이 파일 하나)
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
 * 받는 곳은 설정한 에스크로 주소 하나로 고정되고, 보내는 데이터는 `encodeEscrowCall`이 만든 에스크로 함수 일곱뿐이다.
 */
@Injectable()
export class EscrowOperator implements EscrowPort {
  private readonly publicClient: PublicClient;
  private readonly chain;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CHAIN_SETTINGS) private readonly settings: ChainSettings,
    @Inject(CHAIN_TRANSPORT) private readonly transport: Transport,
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

  private async sendNow(call: EscrowCall): Promise<Hex> {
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
    let receipt;
    try {
      receipt = await this.publicClient.waitForTransactionReceipt({ hash, timeout: EscrowOperator.receiptTimeoutMs });
    } catch {
      // 영수증을 못 받았다: 올라갔는지 모른다. 다시 보내지 않고 체인을 다시 읽어 맞춘다.
      throw new EscrowUnknownError(call.fn, hash);
    }
    if (receipt.status !== "success") throw new AppError("INTERNAL", "에스크로 거래가 되돌려졌다: " + call.fn);
    return hash;
  }

  /** 체인이 이름 있는 오류로 거절했으면 확실한 실패(AppError), 그 밖의 오류(연결, 시간 초과)는 알 수 없음이다. */
  private asFailure(error: unknown, fn: string): AppError | EscrowUnknownError {
    const decoded = decodeChainError(error);
    if (decoded.name !== null) return new AppError(decoded.code, "에스크로 " + decoded.name);
    return new EscrowUnknownError(fn);
  }
}
