import type { Address, ChainConfig } from "@yongi/shared";
import type { Hex } from "viem";
import { getChainConfig, findDeployment } from "@yongi/shared";
import type { Transport } from "viem";
import { http } from "viem";

/** viem 전송. 운영은 공개 RPC(http), 시험은 mock 전송으로 바꾼다 (시험에서 실제 네트워크 호출 없음). */
export const CHAIN_TRANSPORT = "CHAIN_TRANSPORT";
export const CHAIN_SETTINGS = "CHAIN_SETTINGS";

/** 체인 설정(주소, chainId)은 packages/shared/config에서만 온다 (CLAUDE.md 절대 규칙 10). */
export type ChainSettings = {
  config: ChainConfig;
  /** 배포 결과 파일의 값. 1a에는 배포가 없어 비어 있다. */
  errandRouter?: Address;
  /** 중고 에스크로(MarketEscrow) 주소 (배포 결과 파일). 없으면 에스크로 호출은 설정 없음으로 거절한다. */
  marketEscrow?: Address;
  /** 로그를 읽기 시작할 블록 (배포 결과 파일의 `blocks`). 0부터 훑지 않는다. 없으면 로그를 읽는 기능은 설정 없음 오류로 실패한다. */
  routerFromBlock?: bigint;
  /**
   * 본인 인증 EAS: 주소, 스키마, 발행자(attester). 셋이 shared 설정에 고정되기 전(Q-11)에는 없다. 없으면 본인 인증 확인은 거절한다.
   */
  eas?: { address: Address; schema: Hex; attester: Address };
};

export function defaultChainSettings(): ChainSettings {
  const config = getChainConfig();
  const deployment = findDeployment(config.chainId, config.profile);
  return {
    config,
    ...(deployment?.contracts.errandRouter === undefined ? {} : { errandRouter: deployment.contracts.errandRouter }),
    ...(deployment?.contracts.marketEscrow === undefined ? {} : { marketEscrow: deployment.contracts.marketEscrow }),
    ...(deployment?.blocks?.["errandRouter"] === undefined ? {} : { routerFromBlock: BigInt(deployment.blocks["errandRouter"]) }),
  };
}

export function defaultTransport(config: ChainConfig): Transport {
  // 공개 RPC 클라이언트 하나, 재시도와 시간 제한 (chain.md)
  return http(config.rpcUrl, { retryCount: 2, timeout: 8000 });
}
