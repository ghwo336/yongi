import { z } from "zod";
import { AddressSchema, Hex32Schema } from "../../hex";

/**
 * 배포 결과 파일 `config/deployments/<chainId>.<profile>.json`의 모양.
 * 배포 스크립트(사람 손, 1b)가 쓰고 앱, 서버가 읽는다. 주소는 체인 값이라 이 폴더에만 둔다.
 */
export const DeploymentSchema = z.object({
  chainId: z.number().int().positive(),
  profile: z.string().min(1),
  contracts: z.object({
    errandRouter: AddressSchema.optional(),
    errandRouterImpl: AddressSchema.optional(),
    marketEscrow: AddressSchema.optional(),
    peerPay: AddressSchema.optional(),
  }),
  blocks: z.record(z.string(), z.number().int().nonnegative()).optional(),
  policyHash: Hex32Schema.optional(),
});
export type Deployment = z.infer<typeof DeploymentSchema>;

export function deploymentFileName(chainId: number, profile: string): string {
  return String(chainId) + "." + profile + ".json";
}

/** 파일 내용을 읽고, 파일 이름이 가리키는 체인과 프로필이 안쪽 값과 같은지 본다. */
export function parseDeployment(raw: unknown, expected: { chainId: number; profile: string }): Deployment {
  const parsed = DeploymentSchema.parse(raw);
  if (parsed.chainId !== expected.chainId || parsed.profile !== expected.profile) {
    throw new Error("배포 파일의 chainId 또는 profile이 파일 이름과 다르다");
  }
  return parsed;
}
