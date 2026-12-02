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
import { encodeEscrowCall } from "./escrow-port";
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

  async send(call: EscrowCall): Promise<Hex> {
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
      throw this.asAppError(error);
    }
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
    if (receipt.status !== "success") throw new AppError("INTERNAL", "에스크로 거래가 되돌려졌다: " + call.fn);
    return hash;
  }

  private asAppError(error: unknown): AppError {
    const decoded = decodeChainError(error);
    // 오류 이름이 있으면 errors.md 대응표의 코드로 (ShipDeadlinePassed는 MARKET_DEAL_EXPIRED, TooLate는 MARKET_DISPUTE_CLOSED)
    if (decoded.name !== null) return new AppError(decoded.code, "에스크로 " + decoded.name);
    return new AppError("INTERNAL", "에스크로 거래를 보내지 못했다");
  }
}
