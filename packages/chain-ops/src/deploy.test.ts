import { mkdtempSync, writeFileSync, chmodSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAbiItem, getAddress, toFunctionSelector } from "viem";
import type { AbiFunction } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { MockServiceId, TESTNET, errandRouterAbi, marketEscrowAbi, onchainServiceId, deploymentFileName } from "@yongi/shared";
import { loadArtifact } from "./artifacts";
import { publicClientFor } from "./clients";
import { OPERATOR_KEY_ENV, runDeployCli } from "./cli-deploy";
import { readDeployment } from "./deployments-file";
import { confirmationValue } from "./guards";
import { iPclAbi } from "./pcl-abi";
import { policyHash } from "./policy";
import { startAnvil, prepareLocalChain, rpcCall } from "./testing/anvil";
import type { LocalAnvil } from "./testing/anvil";

const hasAnvil = spawnSync("anvil", ["--version"], { stdio: "ignore" }).status === 0;
const hasArtifacts = (() => {
  try {
    loadArtifact("MockPcl");
    loadArtifact("ErrandRouter");
    loadArtifact("MarketEscrow");
    return true;
  } catch {
    return false;
  }
})();
const canRun = hasAnvil && hasArtifacts;

function collect(): { io: { out(l: string): void; err(l: string): void }; text(): string; errText(): string } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (l) => out.push(l), err: (l) => err.push(l) }, text: () => out.join("\n"), errText: () => err.join("\n") };
}

describe("MockPcl이 IPcl과 같은 선택자를 가진다", () => {
  it.skipIf(!hasArtifacts)("쓰는 네 함수의 선택자가 마루 ABI와 같다", () => {
    const mock = loadArtifact("MockPcl");
    for (const name of ["deployPclProxy", "changeContractPolicies", "contractPolicies", "policyTemplate"] as const) {
      const real = getAbiItem({ abi: iPclAbi, name });
      const fake = getAbiItem({ abi: mock.abi, name } as never) as AbiFunction | undefined;
      if (real === undefined || fake === undefined) throw new Error(name);
      expect(toFunctionSelector(fake), name).toBe(toFunctionSelector(real));
    }
  });
});

describe.skipIf(!canRun)("배포 스크립트 (로컬 anvil, 테스트넷 RPC 없음)", () => {
  let anvil: LocalAnvil;
  let dir: string;
  let servicesFile: string;
  const operatorKey = generatePrivateKey(); // 시험 안에서만 만든 일회용 키 (로컬 anvil 전용, 저장하지 않는다)
  const operator = privateKeyToAccount(operatorKey).address;
  const escrowOperator = privateKeyToAccount(generatePrivateKey()).address;
  const serviceKeys: Record<string, string> = {};

  beforeAll(async () => {
    anvil = await startAnvil(TESTNET.chainId);
    await prepareLocalChain(anvil.url, TESTNET, [operator]);
    dir = mkdtempSync(join(tmpdir(), "chain-ops-deploy-"));
    mkdirSync(join(dir, "keys"));
    for (const id of MockServiceId.options) serviceKeys[id] = generatePrivateKey();
    servicesFile = join(dir, "keys", "services.json");
    writeFileSync(servicesFile, JSON.stringify(serviceKeys));
    chmodSync(servicesFile, 0o600);
  });

  afterAll(async () => {
    await anvil.stop();
  });

  const baseArgs = (outDir: string): string[] => ["--rpc", anvil.url, "--escrow-operator", escrowOperator, "--services-file", servicesFile, "--out-dir", outDir];

  it("--dry-run(기본)은 시뮬레이션 뒤 되돌리고 파일을 쓰지 않으며 키 모양을 출력하지 않는다", async () => {
    const pub = publicClientFor(TESTNET, anvil.url);
    const before = await pub.getBlockNumber();
    const outDir = join(dir, "dry");
    const c = collect();
    const code = await runDeployCli(["--operator", operator, ...baseArgs(outDir)], {}, c.io);
    expect(c.errText()).toBe("");
    expect(code).toBe(0);
    expect(c.text()).toContain("--dry-run: 보내지 않는다");
    expect(c.text()).toContain("시뮬레이션 성공");
    expect(await pub.getBlockNumber()).toBe(before); // 되돌렸다
    expect(existsSync(outDir)).toBe(false);
    const everything = c.text() + c.errText();
    for (const key of [operatorKey, ...Object.values(serviceKeys)]) expect(everything).not.toContain(key.slice(2));
    // 정산 주소(키에서 나온 주소)는 계획에 나온다
    for (const key of Object.values(serviceKeys)) expect(everything).toContain(privateKeyToAccount(key as `0x${string}`).address);
  });

  it("--run은 확인 환경 변수가 없으면 아무것도 보내지 않고 거절한다", async () => {
    const pub = publicClientFor(TESTNET, anvil.url);
    const before = await pub.getBlockNumber();
    const c = collect();
    const code = await runDeployCli(["--run", "--key-from-env", ...baseArgs(join(dir, "never"))], { [OPERATOR_KEY_ENV]: operatorKey }, c.io);
    expect(code).toBe(2);
    expect(c.errText()).toContain("YONGI_CONFIRM_BROADCAST");
    expect(c.text()).toBe("");
    expect(await pub.getBlockNumber()).toBe(before);
    expect(existsSync(join(dir, "never"))).toBe(false);
  });

  it("틀린 확인 값, 키 없음, 로컬이 아닌 --rpc, 모르는 옵션은 모두 거절한다", async () => {
    const run = async (argv: string[], env: Record<string, string>): Promise<{ code: number; err: string }> => {
      const c = collect();
      const code = await runDeployCli(argv, env, c.io);
      return { code, err: c.errText() };
    };
    const good = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET) };
    expect((await run(["--run", "--key-from-env", ...baseArgs(join(dir, "x2"))], { ...good })).err).toContain(OPERATOR_KEY_ENV);
    expect((await run(["--run", "--key-from-env", ...baseArgs(join(dir, "x3"))], { [OPERATOR_KEY_ENV]: operatorKey, YONGI_CONFIRM_BROADCAST: "deploy:1:testnet" })).code).toBe(2);
    expect((await run(["--dry-run", "--operator", operator, "--rpc", "https://rpc.example.com", "--escrow-operator", escrowOperator, "--services-file", servicesFile], {})).err).toContain("로컬 노드");
    expect((await run(["--dry-run", "--run"], {})).code).toBe(2);
    expect((await run(["--nope"], {})).code).toBe(2);
    expect((await run(["--dry-run", "--operator", "0x1234", ...baseArgs(join(dir, "x4"))], {})).err).toContain("--operator");
  });

  it("목 서비스 키 파일이 0600이 아니면 거절한다", async () => {
    const loose = join(dir, "keys", "loose.json");
    writeFileSync(loose, JSON.stringify(serviceKeys));
    chmodSync(loose, 0o644);
    const c = collect();
    const code = await runDeployCli(["--operator", operator, "--rpc", anvil.url, "--escrow-operator", escrowOperator, "--services-file", loose], {}, c.io);
    expect(code).toBe(2);
    expect(c.errText()).toContain("0600");
  });

  it("노드의 chainId가 설정과 다르면 거절한다", async () => {
    const other = await startAnvil(TESTNET.chainId + 1);
    try {
      const c = collect();
      const code = await runDeployCli(["--operator", operator, "--rpc", other.url, "--escrow-operator", escrowOperator, "--services-file", servicesFile], {}, c.io);
      expect(code).toBe(1);
      expect(c.errText()).toContain("chainId");
    } finally {
      await other.stop();
    }
  });

  it("--run: 확인 환경 변수와 키가 있으면 배포하고 기록 파일을 쓰고, 다시 돌리면 거절한다", async () => {
    const outDir = join(dir, "real");
    const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET), [OPERATOR_KEY_ENV]: operatorKey };
    const c = collect();
    const code = await runDeployCli(["--run", "--key-from-env", ...baseArgs(outDir)], env, c.io);
    expect(c.errText()).toBe("");
    expect(code).toBe(0);
    // 보내기 전에 계획과 거래 내용을 보여 줬다
    expect(c.text()).toContain("--run: 실제로 보낸다");
    expect(c.text()).toContain("보냄: 2 deployPclProxy | to " + TESTNET.contracts.pclPrecompile);
    expect(c.text().toLowerCase()).not.toContain(operatorKey.slice(2).toLowerCase());
    expect(c.text()).toMatch(/-> 거래 0x[0-9a-f]{64} 블록/); // 거래 해시는 가리지 않는다
    expect(c.text()).toMatch(/정책 해시 0x[0-9a-f]{64}/);

    const deployment = readDeployment(outDir, TESTNET.chainId, TESTNET.profile); // DeploymentSchema 왕복
    expect(existsSync(join(outDir, deploymentFileName(TESTNET.chainId, TESTNET.profile)))).toBe(true);
    const router = deployment.contracts.errandRouter;
    const escrow = deployment.contracts.marketEscrow;
    if (router === undefined || escrow === undefined || deployment.contracts.errandRouterImpl === undefined) throw new Error("주소 없음");
    expect(deployment.blocks?.errandRouter).toBeGreaterThan(0);
    expect(deployment.policyHash).toMatch(/^0x[0-9a-f]{64}$/);

    const pub = publicClientFor(TESTNET, anvil.url);
    expect(await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "owner" })).toBe(getAddress(operator));
    expect(await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "identityRegistry" })).toBe(TESTNET.contracts.identityRegistry);
    for (const id of MockServiceId.options) {
      const got = (await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "services", args: [onchainServiceId(id) as `0x${string}`] })) as readonly [string, boolean];
      expect(got[0]).toBe(privateKeyToAccount(serviceKeys[id] as `0x${string}`).address);
      expect(got[1]).toBe(true);
    }
    const market = (await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "services", args: [onchainServiceId("market") as `0x${string}`] })) as readonly [string, boolean];
    expect(market[0]).toBe(escrow);
    expect(await pub.readContract({ address: escrow, abi: marketEscrowAbi, functionName: "operator" })).toBe(getAddress(escrowOperator));
    expect(await pub.readContract({ address: escrow, abi: marketEscrowAbi, functionName: "resolver" })).toBe(getAddress(escrowOperator));
    expect(await pub.readContract({ address: escrow, abi: marketEscrowAbi, functionName: "router" })).toBe(router);
    const stored = (await pub.readContract({ address: TESTNET.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [router] })) as {
      _contract: `0x${string}`;
      admin: `0x${string}`;
      policies: readonly { templateId: string; policy: `0x${string}`; selector: `0x${string}` }[];
    };
    expect(policyHash(stored)).toBe(deployment.policyHash);
    expect(stored.policies).toHaveLength(1);

    // 같은 체인과 프로필에 다시 배포하지 않는다
    const again = collect();
    expect(await runDeployCli(["--run", "--key-from-env", ...baseArgs(outDir)], env, again.io)).toBe(2);
    expect(again.errText()).toContain("이미 있다");
    // 노드 상태 확인용 (스냅샷 되돌림이 진짜 되돌렸는지 위 시험이 본다)
    expect(await rpcCall(anvil.url, "eth_chainId")).toBe("0x" + TESTNET.chainId.toString(16));
  });
});
