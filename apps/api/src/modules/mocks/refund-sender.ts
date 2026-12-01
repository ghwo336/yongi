import { ERRAND_ROUTER_ABI } from "../chain/abi";
import { getChainConfig } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { defineChain, http } from "viem";
import type { Hex } from "viem";
// verify-allow: R2 목 가게 환불 서명: 우리 테스트 가게 EOA 키만 (사용자 키 아님), 이 파일 하나가 보내는 자리다 (mock-services.md, 호재 확인)
import { createWalletClient } from "viem";
// verify-allow: R2 목 가게 환불 서명 (위와 같음)
import { privateKeyToAccount } from "viem/accounts";

/**
 * 목 가게 환불을 체인에 보내는 자리 (mock-services.md "키는 서버의 목 서비스 모듈만 읽어 환불 서명에 쓴다").
 * 테스트용 가짜로 바꿀 수 있게 포트로 둔다 (MOCK_REFUND_SENDER).
 */
export const MOCK_REFUND_SENDER = "MOCK_REFUND_SENDER";
export interface MockRefundSender {
  /** 키의 주소 (그 결제의 payee와 맞는지 보려고). 키는 밖으로 나가지 않는다. */
  addressOf(shopKey: Hex): Address;
  /** ErrandRouter.refund(errandRef)를 목 가게가 `amount`를 실어 보낸다. 거래 해시만 돌려준다. */
  refund(shopKey: Hex, router: Address, errandRef: Hex, amount: bigint): Promise<Hex>;
}

/** viem 구현. 체인 값은 shared config에서만 온다. 키는 로그나 오류 글에 넣지 않는다. */
export const viemRefundSender: MockRefundSender = {
  // verify-allow: R2 목 가게 환불 서명 (위와 같음)
  addressOf: (shopKey) => privateKeyToAccount(shopKey).address,
  async refund(shopKey, router, errandRef, amount) {
    const config = getChainConfig();
    const chain = defineChain({
      id: config.chainId,
      name: config.name,
      nativeCurrency: { name: config.nativeDenom, symbol: config.nativeDenom, decimals: config.decimals },
      rpcUrls: { default: { http: [config.rpcUrl] } },
    });
    // verify-allow: R2 목 가게 환불 서명 (위와 같음)
    const client = createWalletClient({ account: privateKeyToAccount(shopKey), chain, transport: http(config.rpcUrl, { timeout: 8000 }) });
    // verify-allow: R2 목 가게 환불의 유일한 전송 자리: 목 가게 EOA가 같은 금액으로 refund (돈은 컨트랙트가 payer에게만 보낸다)
    return client.writeContract({ address: router, abi: ERRAND_ROUTER_ABI, functionName: "refund", args: [errandRef], value: amount });
  },
};
