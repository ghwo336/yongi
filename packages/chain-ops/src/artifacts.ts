import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Abi, Hex } from "viem";

/** 저장소 루트 (이 파일은 packages/chain-ops/src 에 있다). */
export function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
}

export type Artifact = { abi: Abi; bytecode: Hex; deployedBytecode: Hex };

/** forge 산출물(contracts/out)에서 읽는다. 없으면 먼저 `pnpm contracts:build`. */
export function loadArtifact(name: string, root: string = repoRoot()): Artifact {
  const file = join(root, "contracts", "out", name + ".sol", name + ".json");
  if (!existsSync(file)) throw new Error("컨트랙트 산출물이 없다: " + file + " (먼저 pnpm contracts:build)");
  const json = JSON.parse(readFileSync(file, "utf8")) as {
    abi: Abi;
    bytecode: { object: string };
    deployedBytecode: { object: string };
  };
  return { abi: json.abi, bytecode: json.bytecode.object as Hex, deployedBytecode: json.deployedBytecode.object as Hex };
}
