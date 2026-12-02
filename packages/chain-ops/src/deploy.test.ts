import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAbiItem, getAddress, toFunctionSelector } from "viem";
import type { AbiFunction } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { MockServiceId, TESTNET, errandRouterAbi, marketEscrowAbi, onchainServiceId, deploymentFileName, wonToAokrw } from "@yongi/shared";
import { loadArtifact } from "./artifacts";
import { publicClientFor } from "./clients";
import { OPERATOR_KEY_ENV, runDeployCli } from "./cli-deploy";
import { readDeployment } from "./deployments-file";
import { GuardError, confirmationValue } from "./guards";
import { iPclAbi } from "./pcl-abi";
import { PAY_PERIODIC_LIMIT_WON, policyHash } from "./policy";
import { startAnvil, prepareLocalChain, rpcCall } from "./testing/anvil";
import { payeeArgsFor } from "./testing/fixture";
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
  let payeeArgs: string[];
  const operatorKey = generatePrivateKey(); // 시험 안에서만 만든 일회용 키 (로컬 anvil 전용, 저장하지 않는다)
  const operator = privateKeyToAccount(operatorKey).address;
  const escrowOperator = privateKeyToAccount(generatePrivateKey()).address;
  const serviceKeys: Record<string, string> = {};

  beforeAll(async () => {
    anvil = await startAnvil(TESTNET.chainId);
    await prepareLocalChain(anvil.url, TESTNET, [operator]);
    dir = mkdtempSync(join(tmpdir(), "chain-ops-deploy-"));
    // 목 서비스 키는 배포 스크립트에 들어가지 않는다. 주소만 --service-payee 로 준다 (Y-21)
    for (const id of MockServiceId.options) serviceKeys[id] = generatePrivateKey();
    payeeArgs = payeeArgsFor(serviceKeys as Record<string, `0x${string}`>);
  });

  afterAll(async () => {
    await anvil.stop();
  });

  const baseArgs = (outDir: string): string[] => ["--rpc", anvil.url, "--escrow-operator", escrowOperator, ...payeeArgs, "--out-dir", outDir];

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
    expect(everything).not.toContain(operatorKey.slice(2));
    // 정산 주소는 계획에 나온다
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
    expect((await run(["--dry-run", "--operator", operator, "--rpc", "https://rpc.example.com", "--escrow-operator", escrowOperator, ...payeeArgs], {})).err).toContain("로컬 노드");
    expect((await run(["--dry-run", "--run"], {})).code).toBe(2);
    expect((await run(["--nope"], {})).code).toBe(2);
    expect((await run(["--dry-run", "--operator", "0x1234", ...baseArgs(join(dir, "x4"))], {})).err).toContain("--operator");
  });

  it("--service-payee는 목 서비스 셋 모두, 한 번씩, 0 주소가 아닌 주소로만 받는다. 키 파일 옵션은 없다", async () => {
    const run = async (extra: string[]): Promise<{ code: number; err: string }> => {
      const c = collect();
      const code = await runDeployCli(["--operator", operator, "--rpc", anvil.url, "--escrow-operator", escrowOperator, ...extra], {}, c.io);
      return { code, err: c.errText() };
    };
    const [first, ...others] = [...MockServiceId.options];
    const addrOf = (id: string): string => privateKeyToAccount(serviceKeys[id] as `0x${string}`).address;
    const all = (ids: readonly string[]): string[] => ids.flatMap((id) => ["--service-payee", id + "=" + addrOf(id)]);
    expect((await run([])).err).toContain("--service-payee 가 빠졌다");
    expect((await run(all(others))).err).toContain(String(first));
    expect((await run([...all(MockServiceId.options), "--service-payee", String(first) + "=" + addrOf(String(first))])).err).toContain("두 번");
    expect((await run([...all(others), "--service-payee", String(first) + "=0x" + "0".repeat(40)])).err).toContain("0 주소");
    expect((await run([...all(others), "--service-payee", String(first) + "=0x1234"])).err).toContain("주소");
    expect((await run([...all(MockServiceId.options), "--service-payee", "nope-mock=" + addrOf(String(first))])).err).toContain("모른다");
    expect((await run([...all(MockServiceId.options), "--services-file", "x.json"])).code).toBe(2);
    expect((await run(all(MockServiceId.options))).code).toBe(0);
  });

  it("--key-from-env는 로컬 --rpc 없이는 거절한다 (실제 체인 설정값 RPC로는 아무것도 하지 않는다)", async () => {
    const c = collect();
    const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET), [OPERATOR_KEY_ENV]: operatorKey };
    const code = await runDeployCli(["--run", "--key-from-env", "--escrow-operator", escrowOperator, ...payeeArgs, "--out-dir", join(dir, "nokey")], env, c.io);
    expect(code).toBe(2);
    expect(c.errText()).toContain("숨김 입력");
    expect(c.text()).toBe("");
  });

  it("노드의 chainId가 설정과 다르면 거절한다", async () => {
    const other = await startAnvil(TESTNET.chainId + 1);
    try {
      const c = collect();
      const code = await runDeployCli(["--operator", operator, "--rpc", other.url, "--escrow-operator", escrowOperator, ...payeeArgs], {}, c.io);
      expect(code).toBe(1);
      expect(c.errText()).toContain("chainId");
    } finally {
      await other.stop();
    }
  });

  it("--run은 첫 거래 전에 yes를 직접 받는다 (--key-from-env여도). yes가 아니면 아무것도 보내지 않는다", async () => {
    const pub = publicClientFor(TESTNET, anvil.url);
    const outDir = join(dir, "pause");
    const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET), [OPERATOR_KEY_ENV]: operatorKey };
    const before = await pub.getBlockNumber();
    for (const answer of ["", "no", "y", "YES", "yes please"]) {
      const c = collect();
      const asked: string[] = [];
      const prompts = { readKey: () => Promise.reject(new Error("부르면 안 된다")), ask: (q: string) => (asked.push(q), Promise.resolve(answer)) };
      const code = await runDeployCli(["--run", "--key-from-env", ...baseArgs(outDir)], env, c.io, prompts);
      expect(code, answer).toBe(2);
      expect(asked).toHaveLength(1);
      expect(c.text()).toContain("== 배포 계획"); // 계획은 물어보기 전에 보여 줬다
      expect(c.text()).not.toContain("보냄:");
      expect(c.errText()).toContain("yes");
    }
    expect(await pub.getBlockNumber()).toBe(before);
    expect(existsSync(outDir)).toBe(false);
    // 입력이 끝나도(EOF) 안 보낸다
    const eof = collect();
    const noInput = { readKey: () => Promise.reject(new Error("x")), ask: () => Promise.reject(new GuardError("입력이 끝났다 (EOF)")) };
    expect(await runDeployCli(["--run", "--key-from-env", ...baseArgs(outDir)], env, eof.io, noInput)).toBe(2);
    expect(await pub.getBlockNumber()).toBe(before);
  });

  it("--skip-confirm-local-test 는 로컬 --rpc에서만 받는다 (시험용 플래그)", async () => {
    const c = collect();
    const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET) };
    const prompts = { readKey: () => Promise.resolve(operatorKey), ask: () => Promise.resolve("") };
    const code = await runDeployCli(["--run", "--skip-confirm-local-test", "--escrow-operator", escrowOperator, ...payeeArgs, "--out-dir", join(dir, "skip-nonlocal")], env, c.io, prompts);
    expect(code).toBe(2);
    expect(c.errText()).toContain("로컬 노드");
  });

  it("모르는 프로필 이름은 상속된 속성 이름이어도 거절한다", async () => {
    for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty", "nope"]) {
      const c = collect();
      expect(await runDeployCli(["--profile", bad, "--dry-run", "--operator", operator, "--rpc", anvil.url], {}, c.io), bad).toBe(2);
      expect(c.errText()).toContain("모르는 프로필");
    }
  });

  it("--run: 확인 환경 변수와 키가 있으면 배포하고 기록 파일을 쓰고, 다시 돌리면 거절한다", async () => {
    const outDir = join(dir, "real");
    const env = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET), [OPERATOR_KEY_ENV]: operatorKey };
    const c = collect();
    const code = await runDeployCli(["--run", "--key-from-env", "--skip-confirm-local-test", ...baseArgs(outDir)], env, c.io);
    expect(c.errText()).toBe("");
    expect(code).toBe(0);
    // 보내기 전에 계획과 거래 내용을 보여 줬다
    expect(c.text()).toContain("--run: 실제로 보낸다");
    expect(c.text()).toContain("보냄: 2 deployPclProxy | to " + TESTNET.contracts.pclPrecompile);
    // 계획 번호와 거래 번호가 같다 (서비스 수와 상관없이 5, 6, 7)
    const text = c.text();
    expect(text).toMatch(/\n5\. 프록시\.registerService\(order-mock/);
    expect(text).toContain("보냄: 5 registerService order-mock");
    expect(text).toMatch(/\n6\. MarketEscrow 배포/);
    expect(text).toContain("보냄: 6 MarketEscrow");
    expect(text).toMatch(/\n7\. 프록시\.registerService\(market/);
    expect(text).toContain("보냄: 7 registerService market");
    // 계획에 걸릴 정책 값이 풀려 있고, 거래마다 뜻이 한 줄 나온다
    expect(text).toContain("걸리는 정책 LOGICAL_POLICY");
    expect(text).toContain("maxAmount=" + wonToAokrw(PAY_PERIODIC_LIMIT_WON).toString());
    expect(text).toMatch(/보냄: 3 changeContractPolicies[^\n]*\n {2}뜻: 프록시 0x[0-9a-fA-F]{40} 의 정책 admin을/);
    expect(text.match(/\n {2}뜻: /g)?.length).toBe(MockServiceId.options.length + 5);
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
    expect(await runDeployCli(["--run", "--key-from-env", "--skip-confirm-local-test", ...baseArgs(outDir)], env, again.io)).toBe(2);
    expect(again.errText()).toContain("이미 있다");
    // 노드 상태 확인용 (스냅샷 되돌림이 진짜 되돌렸는지 위 시험이 본다)
    expect(await rpcCall(anvil.url, "eth_chainId")).toBe("0x" + TESTNET.chainId.toString(16));
  });
});
