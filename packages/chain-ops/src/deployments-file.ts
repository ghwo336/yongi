import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deploymentFileName, parseDeployment } from "@yongi/shared";
import type { Deployment } from "@yongi/shared";
import { repoRoot } from "./artifacts";

export function defaultDeploymentsDir(root: string = repoRoot()): string {
  return join(root, "packages", "shared", "src", "config", "deployments");
}

/** DeploymentSchema로 검증한 뒤 쓴다 (배포 중간 기록도 같은 모양). 임시 파일에 쓰고 옮겨 반쯤 쓴 파일이 남지 않게 한다. */
export function writeDeployment(dir: string, deployment: Deployment): string {
  parseDeployment(deployment, { chainId: deployment.chainId, profile: deployment.profile });
  mkdirSync(dir, { recursive: true });
  const file = join(dir, deploymentFileName(deployment.chainId, deployment.profile));
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(deployment, null, 2) + "\n");
  renameSync(tmp, file);
  return file;
}

export function readDeployment(dir: string, chainId: number, profile: string): Deployment {
  const file = join(dir, deploymentFileName(chainId, profile));
  return parseDeployment(JSON.parse(readFileSync(file, "utf8")), { chainId, profile });
}
