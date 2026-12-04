import testnet450815 from "./450815.testnet.json";
import { parseDeployment } from "./schema";
import type { Deployment } from "./schema";

export * from "./schema";

/**
 * 배포 결과 목록. 배포 스크립트가 쓴 `<chainId>.<profile>.json`을 여기에 import로 더한다.
 * 테스트넷 450815: 2026-12-04 배포 (ErrandRouter 프록시, MarketEscrow, 목 서비스 4개와 market 등록).
 */
export const DEPLOYMENTS: readonly Deployment[] = [parseDeployment(testnet450815, { chainId: 450815, profile: "testnet" })];

export function findDeployment(chainId: number, profile: string): Deployment | undefined {
  return DEPLOYMENTS.find((d) => d.chainId === chainId && d.profile === profile);
}
