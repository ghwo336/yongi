import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import { MockServiceId, TESTNET } from "@yongi/shared";
import { OPERATOR_KEY_ENV, runDeployCli } from "../cli-deploy";
import { confirmationValue } from "../guards";
import { prepareLocalChain, startAnvil } from "./anvil";
import type { LocalAnvil } from "./anvil";

/** 시험 전용: 로컬 anvil + 일회용 키들(메모리와 임시 폴더에만 있다, 로컬 anvil 전용) + 목 서비스 키 파일. */
export type Fixture = {
  anvil: LocalAnvil;
  dir: string;
  /** 사람의 apps/api/.env 흉내: MOCK_SHOP_KEYS 한 줄, 0600 */
  envFile: string;
  /** 배포 스크립트에 줄 --service-payee 인자들 (주소만) */
  payeeArgs: string[];
  serviceKeys: Record<string, Hex>;
  operatorKey: Hex;
  operator: Address;
  escrowOperator: Address;
  deployDir: string;
  stop(): Promise<void>;
};

export function writeEnvFile(dir: string, serviceKeys: Record<string, Hex>, name = ".env"): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, "# 시험용\nOTHER=1\nMOCK_SHOP_KEYS='" + JSON.stringify(serviceKeys) + "'\n");
  chmodSync(file, 0o600);
  return file;
}

export function payeeArgsFor(serviceKeys: Record<string, Hex>): string[] {
  return Object.entries(serviceKeys).flatMap(([id, key]) => ["--service-payee", id + "=" + privateKeyToAccount(key).address]);
}

export async function createFixture(): Promise<Fixture> {
  const anvil = await startAnvil(TESTNET.chainId);
  const operatorKey = generatePrivateKey();
  const operator = privateKeyToAccount(operatorKey).address;
  const escrowOperator = privateKeyToAccount(generatePrivateKey()).address;
  await prepareLocalChain(anvil.url, TESTNET, [operator]);
  const dir = mkdtempSync(join(tmpdir(), "chain-ops-"));
  const serviceKeys: Record<string, Hex> = {};
  for (const id of MockServiceId.options) serviceKeys[id] = generatePrivateKey();
  const envFile = writeEnvFile(dir, serviceKeys);
  const payeeArgs = payeeArgsFor(serviceKeys);
  return { anvil, dir, envFile, payeeArgs, serviceKeys, operatorKey, operator, escrowOperator, deployDir: join(dir, "deployments"), stop: () => anvil.stop() };
}

/** 이 fixture 위에 배포를 실제로 한 번 한다 (로컬 노드, 일회용 키). */
export async function deployOnFixture(f: Fixture): Promise<number> {
  const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET), [OPERATOR_KEY_ENV]: f.operatorKey };
  return await runDeployCli(
    ["--run", "--key-from-env", "--skip-confirm-local-test", "--rpc", f.anvil.url, "--escrow-operator", f.escrowOperator, ...f.payeeArgs, "--out-dir", f.deployDir],
    env,
    { out: () => undefined, err: () => undefined },
  );
}
