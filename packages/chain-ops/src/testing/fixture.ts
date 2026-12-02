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
  servicesFile: string;
  serviceKeys: Record<string, Hex>;
  operatorKey: Hex;
  operator: Address;
  escrowOperator: Address;
  deployDir: string;
  stop(): Promise<void>;
};

export async function createFixture(): Promise<Fixture> {
  const anvil = await startAnvil(TESTNET.chainId);
  const operatorKey = generatePrivateKey();
  const operator = privateKeyToAccount(operatorKey).address;
  const escrowOperator = privateKeyToAccount(generatePrivateKey()).address;
  await prepareLocalChain(anvil.url, TESTNET, [operator]);
  const dir = mkdtempSync(join(tmpdir(), "chain-ops-"));
  mkdirSync(join(dir, "keys"));
  const serviceKeys: Record<string, Hex> = {};
  for (const id of MockServiceId.options) serviceKeys[id] = generatePrivateKey();
  const servicesFile = join(dir, "keys", "services.json");
  writeFileSync(servicesFile, JSON.stringify(serviceKeys));
  chmodSync(servicesFile, 0o600);
  return { anvil, dir, servicesFile, serviceKeys, operatorKey, operator, escrowOperator, deployDir: join(dir, "deployments"), stop: () => anvil.stop() };
}

/** 이 fixture 위에 배포를 실제로 한 번 한다 (로컬 노드, 일회용 키). */
export async function deployOnFixture(f: Fixture): Promise<number> {
  const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET), [OPERATOR_KEY_ENV]: f.operatorKey };
  return await runDeployCli(
    ["--run", "--key-from-env", "--rpc", f.anvil.url, "--escrow-operator", f.escrowOperator, "--services-file", f.servicesFile, "--out-dir", f.deployDir],
    env,
    { out: () => undefined, err: () => undefined },
  );
}
