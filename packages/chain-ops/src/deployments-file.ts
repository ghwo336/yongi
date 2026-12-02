import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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

/**
 * 이어서 하기 표지: 배포가 끝나기 전까지만 `<chainId>.<profile>.progress.json` 이 옆에 있다 (끝나면 지운다).
 * 마지막으로 끝난 단계 이름만 담는다. 이 표지는 안내일 뿐이고, 이어서 할 때 단계마다 체인에서 상태를 다시 읽어 확인한다.
 * (배포 결과 파일 스키마는 shared 소유라 단계 필드를 더하지 않고 옆 파일로 둔다.)
 */
export function progressFileName(chainId: number, profile: string): string {
  return String(chainId) + "." + profile + ".progress.json";
}

export function writeProgress(dir: string, chainId: number, profile: string, step: string): void {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, progressFileName(chainId, profile));
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify({ chainId, profile, lastCompletedStep: step }, null, 2) + "\n");
  renameSync(tmp, file);
}

export function readProgress(dir: string, chainId: number, profile: string): { lastCompletedStep: string } | undefined {
  const file = join(dir, progressFileName(chainId, profile));
  if (!existsSync(file)) return undefined;
  const raw = JSON.parse(readFileSync(file, "utf8")) as { lastCompletedStep?: unknown };
  return { lastCompletedStep: typeof raw.lastCompletedStep === "string" ? raw.lastCompletedStep : "unknown" };
}

export function clearProgress(dir: string, chainId: number, profile: string): void {
  rmSync(join(dir, progressFileName(chainId, profile)), { force: true });
}
