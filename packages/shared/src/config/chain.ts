import type { Address } from "../hex";
import { isAddress, isHex32 } from "../hex";

/**
 * 체인 설정의 유일한 자리 (CLAUDE.md 절대 규칙 10). 체인 ID, RPC 주소, 컨트랙트 주소, 프리컴파일 주소는
 * 다른 코드나 .env에 두지 않는다. 근거: docs/wiki/maroo/facts.md.
 * 메인넷 프리뷰(41001), 메인넷(410)은 등록 전 합의 값(잠정)이고 RPC, 탐색기가 없어 넣지 않는다.
 */
export type ChainProfile = "testnet";

export type ChainContracts = {
  entryPoint: Address; // 파우치 4337 EntryPoint, PCL 신뢰 엔트리포인트
  identityRegistry: Address; // ERC-8004 IdentityRegistry
  pclPrecompile: Address; // PCL 프리컴파일
  reputationRegistry: Address | null; // ERC-8004 평판. 1차는 비워 둔다 (Y-16 8)
  validationRegistry: Address | null; // ERC-8004 검증. 1차는 비워 둔다 (Y-16 8)
};

export type ChainConfig = {
  profile: ChainProfile;
  /** 테스트넷 체인 ID는 바뀔 예정이다 (확인, 2026-11-11 주간 회의). 여기 한 곳만 고친다. */
  chainId: number;
  name: string;
  /** 체인 denom 문자열이 필요한 곳 전용. 코드와 API의 최소 단위 이름은 네트워크와 상관없이 aokrw 하나. */
  nativeDenom: string;
  decimals: 18;
  rpcUrl: string;
  wsUrl: string;
  /** 탐색기 기본 주소. 경로 틀(/tx/, /address/)은 Blockscout 기본값으로 추정 (확인 필요, 1b에서 실제 거래로). */
  explorerBaseUrl: string;
  contracts: ChainContracts;
  /**
   * 8004 IdentityRegistry 로그를 읽기 시작할 블록. 레지스트리는 우리 배포가 아니라 마루가 미리 배포한 것이라 배포 결과 파일에 없다.
   * 값을 모르면 null이고, 그 동안 이 로그를 읽는 기능(깨우기 상태 읽기)은 설정 없음 오류로 실패한다 (0블록부터 훑지 않는다).
   * 테스트넷은 이 주소에 코드가 처음 생긴 블록이다 (확인: RPC eth_getCode 이진 탐색, 2026-12-04. 6372904에는 코드가 없다).
   */
  identityRegistryFromBlock: number | null;
};

export const TESTNET: ChainConfig = {
  profile: "testnet",
  chainId: 450815,
  name: "Maroo Testnet",
  nativeDenom: "atokrw",
  decimals: 18,
  rpcUrl: "https://rpc-testnet.maroo.io",
  wsUrl: "wss://ws-testnet.maroo.io",
  explorerBaseUrl: "https://explorer-testnet.maroo.io",
  identityRegistryFromBlock: 6372905,
  contracts: {
    entryPoint: "0x433709009B8330FDa32311DF1C2AFA402eD8D009",
    identityRegistry: "0x8004000000000000000000000000000000000001",
    pclPrecompile: "0x1000000000000000000000000000000000000005",
    reputationRegistry: null,
    validationRegistry: null,
  },
};

export const CHAIN_CONFIGS: Readonly<Record<ChainProfile, ChainConfig>> = { testnet: TESTNET };

export const DEFAULT_CHAIN_PROFILE: ChainProfile = "testnet";

export function getChainConfig(profile: ChainProfile = DEFAULT_CHAIN_PROFILE): ChainConfig {
  return CHAIN_CONFIGS[profile];
}

export type Explorer = {
  tx(hash: string): string;
  address(address: string): string;
};

/** 탐색기 주소 틀. 해시와 주소 모양이 아니면 던진다 (엉뚱한 링크를 영수증에 싣지 않는다). */
export function explorerFor(config: ChainConfig): Explorer {
  const base = config.explorerBaseUrl.replace(/\/+$/, "");
  return {
    tx(hash: string): string {
      if (!isHex32(hash)) throw new RangeError("거래 해시는 0x + 64자리 16진수여야 한다");
      return base + "/tx/" + hash;
    },
    address(address: string): string {
      if (!isAddress(address)) throw new RangeError("주소는 0x + 40자리 16진수여야 한다");
      return base + "/address/" + address;
    },
  };
}

/** 기본 체인의 탐색기. `explorer.tx(hash)`, `explorer.address(addr)`. */
export const explorer: Explorer = explorerFor(getChainConfig());
