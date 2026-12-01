import type { Deployment } from "./schema";

export * from "./schema";

/**
 * 배포 결과 목록. 배포 스크립트가 `<chainId>.<profile>.json`을 쓰면 1b에서 여기에 import로 더한다.
 * 1a에는 배포가 없어 비어 있다 (컨트랙트는 로컬 테스트만).
 */
export const DEPLOYMENTS: readonly Deployment[] = [];

export function findDeployment(chainId: number, profile: string): Deployment | undefined {
  return DEPLOYMENTS.find((d) => d.chainId === chainId && d.profile === profile);
}
