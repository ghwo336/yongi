import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeFunctionData } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { TESTNET } from "@yongi/shared";
import { loadArtifact } from "./artifacts";
import { publicClientFor, senderFor } from "./clients";
import { OPERATOR_KEY_ENV } from "./cli-deploy";
import { runPolicyCli } from "./cli-policy";
import { readDeployment, writeDeployment } from "./deployments-file";
import { GuardError, confirmationValue } from "./guards";
import { iPclAbi } from "./pcl-abi";
import { desiredConfig, policyHash } from "./policy";
import { rpcCall } from "./testing/anvil";
import { createFixture, deployOnFixture } from "./testing/fixture";
import type { Fixture } from "./testing/fixture";

const canRun = (() => {
  if (spawnSync("anvil", ["--version"], { stdio: "ignore" }).status !== 0) return false;
  try {
    loadArtifact("MockPcl");
    loadArtifact("ErrandRouter");
    loadArtifact("MarketEscrow");
    return true;
  } catch {
    return false;
  }
})();

function collect(): { io: { out(l: string): void; err(l: string): void }; text(): string; errText(): string } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (l) => out.push(l), err: (l) => err.push(l) }, text: () => out.join("\n"), errText: () => err.join("\n") };
}

describe.skipIf(!canRun)("policy:apply (로컬 anvil, 테스트넷 RPC 없음)", () => {
  let f: Fixture;
  const args = (extra: string[]): string[] => ["--rpc", f.anvil.url, "--deployment-dir", f.deployDir, ...extra];
  const confirm = { YONGI_CONFIRM_BROADCAST: confirmationValue("policy", TESTNET) };

  beforeAll(async () => {
    f = await createFixture();
    expect(await deployOnFixture(f)).toBe(0);
  });
  afterAll(async () => {
    await f.stop();
  });

  async function router(): Promise<`0x${string}`> {
    const addr = readDeployment(f.deployDir, TESTNET.chainId, TESTNET.profile).contracts.errandRouter;
    if (addr === undefined) throw new Error("no router");
    return addr;
  }

  async function wipePolicies(): Promise<void> {
    const proxy = await router();
    const sender = senderFor(TESTNET, f.anvil.url, privateKeyToAccount(f.operatorKey));
    const data = encodeFunctionData({ abi: iPclAbi, functionName: "changeContractPolicies", args: [{ _contract: proxy, admin: f.operator, policies: [] }] });
    await sender.send({ label: "wipe", to: TESTNET.contracts.pclPrecompile, data });
  }

  it("--check(기본)은 배포 직후 차이가 없고 아무것도 보내지 않는다", async () => {
    const pub = publicClientFor(TESTNET, f.anvil.url);
    const before = await pub.getBlockNumber();
    const c = collect();
    expect(await runPolicyCli(args([]), {}, c.io)).toBe(0);
    expect(c.text()).toContain("차이 없음");
    expect(c.text()).toContain("= ");
    expect(await pub.getBlockNumber()).toBe(before);
  });

  it("정책이 어긋나면 --check는 차이를 보이고 3으로 끝난다 (보내지 않는다)", async () => {
    await wipePolicies();
    const pub = publicClientFor(TESTNET, f.anvil.url);
    const before = await pub.getBlockNumber();
    const c = collect();
    expect(await runPolicyCli(args(["--check"]), {}, c.io)).toBe(3);
    expect(c.text()).toContain("+ ");
    expect(c.text()).toContain("LOGICAL_POLICY");
    expect(await pub.getBlockNumber()).toBe(before);
  });

  it("--run은 확인 환경 변수가 없으면 거절한다", async () => {
    const c = collect();
    const code = await runPolicyCli(args(["--run", "--key-from-env"]), { [OPERATOR_KEY_ENV]: f.operatorKey }, c.io);
    expect(code).toBe(2);
    expect(c.errText()).toContain("YONGI_CONFIRM_BROADCAST");
  });

  it("--run은 정책 admin이 아닌 키를 거절한다", async () => {
    const stranger = generatePrivateKey();
    await rpcCall(f.anvil.url, "anvil_setBalance", [privateKeyToAccount(stranger).address, "0xde0b6b3a7640000"]);
    const c = collect();
    const code = await runPolicyCli(args(["--run", "--key-from-env"]), { ...confirm, [OPERATOR_KEY_ENV]: stranger }, c.io);
    expect(code).toBe(2);
    expect(c.errText()).toContain("정책 admin");
  });

  it("--run은 전체 교체로 정책을 되돌려 놓고 배포 파일의 해시를 갱신한다", async () => {
    const c = collect();
    const code = await runPolicyCli(args(["--run", "--key-from-env"]), { ...confirm, [OPERATOR_KEY_ENV]: f.operatorKey }, c.io);
    expect(c.errText()).toBe("");
    expect(code).toBe(0);
    expect(c.text()).toContain("보냄: changeContractPolicies");
    expect(c.text().toLowerCase()).not.toContain(f.operatorKey.slice(2).toLowerCase());
    expect(c.text()).toMatch(/-> 거래 0x[0-9a-f]{64} 블록/);
    expect(c.text()).toMatch(/정책 해시 0x[0-9a-f]{64}/);
    const deployment = readDeployment(f.deployDir, TESTNET.chainId, TESTNET.profile);
    const pub = publicClientFor(TESTNET, f.anvil.url);
    const stored = (await pub.readContract({ address: TESTNET.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [await router()] })) as {
      _contract: `0x${string}`;
      admin: `0x${string}`;
      policies: readonly { templateId: string; policy: `0x${string}`; selector: `0x${string}` }[];
    };
    expect(policyHash(stored)).toBe(deployment.policyHash);
    const again = collect();
    expect(await runPolicyCli(args([]), {}, again.io)).toBe(0);
  });

  it("--run을 숨김 입력(가짜 TTY 대신 주입)으로 받은 키로 하고, 입력이 끝나면 아무것도 보내지 않는다", async () => {
    await wipePolicies();
    const pub = publicClientFor(TESTNET, f.anvil.url);
    const before = await pub.getBlockNumber();
    const eof = collect();
    const noInput = { readKey: () => Promise.reject(new GuardError("키 입력이 끝났다 (EOF)")), ask: () => Promise.resolve("") };
    expect(await runPolicyCli(args(["--run"]), confirm, eof.io, noInput)).toBe(2);
    expect(eof.errText()).toContain("EOF");
    expect(await pub.getBlockNumber()).toBe(before);

    const c = collect();
    const typed = { readKey: () => Promise.resolve(f.operatorKey.slice(2).toUpperCase()), ask: () => Promise.resolve("") };
    expect(await runPolicyCli(args(["--run"]), confirm, c.io, typed)).toBe(0);
    expect(c.errText()).toBe("");
    expect(c.text().toLowerCase()).not.toContain(f.operatorKey.slice(2).toLowerCase());
    expect(c.text()).toMatch(/-> 거래 0x[0-9a-f]{64} 블록/);
  });

  it("--key-from-env는 로컬 --rpc 없이는 거절한다 (실제 체인에서는 숨김 입력만)", async () => {
    const c = collect();
    const code = await runPolicyCli(["--run", "--key-from-env", "--deployment-dir", f.deployDir], { ...confirm, [OPERATOR_KEY_ENV]: f.operatorKey }, c.io);
    expect(code).toBe(2);
    expect(c.errText()).toContain("숨김 입력");
    expect(c.text()).toBe("");
  });

  it("--check는 체인의 정책 해시와 배포 파일의 해시를 비교하고, 다르면 3으로 끝난다", async () => {
    const dep = readDeployment(f.deployDir, TESTNET.chainId, TESTNET.profile);
    const good = collect();
    expect(await runPolicyCli(args(["--check"]), {}, good.io)).toBe(0);
    expect(good.text()).toContain("배포 파일 정책 해시: " + String(dep.policyHash) + " (체인과 같다)");
    writeDeployment(f.deployDir, { ...dep, policyHash: ("0x" + "00".repeat(32)) as `0x${string}` });
    try {
      const bad = collect();
      expect(await runPolicyCli(args(["--check"]), {}, bad.io)).toBe(3);
      expect(bad.text()).toContain("체인과 다르다");
      expect(bad.text()).toContain("정책 해시가 배포 파일 기록과 다르다");
    } finally {
      writeDeployment(f.deployDir, dep);
    }
  });

  it("--operator 가 주소 모양이 아니면 오류다 (admin을 읽을 수 있어도)", async () => {
    for (const bad of ["0x1234", "nope", "0x" + "z".repeat(40)]) {
      const c = collect();
      expect(await runPolicyCli(args(["--operator", bad]), {}, c.io), bad).toBe(2);
      expect(c.errText()).toContain("--operator");
    }
  });

  it("빈 셀렉터 정책이 이미 있으면 경고하고, --run은 --drop-empty-selector 없이는 거절한다 (유지한 채 바꾸지 않는다)", async () => {
    const proxy = await router();
    const sender = senderFor(TESTNET, f.anvil.url, privateKeyToAccount(f.operatorKey));
    const empty = { templateId: "VOLUME_POLICY", policy: "0x1234" as const, selector: "0x" as const };
    const wanted = desiredConfig(TESTNET, proxy, f.operator, []);
    await sender.send({
      label: "empty selector",
      to: TESTNET.contracts.pclPrecompile,
      data: encodeFunctionData({ abi: iPclAbi, functionName: "changeContractPolicies", args: [{ ...wanted, policies: [...wanted.policies, empty] }] }),
    });
    const pub = publicClientFor(TESTNET, f.anvil.url);
    const check = collect();
    expect(await runPolicyCli(args(["--check"]), {}, check.io)).toBe(3);
    expect(check.text()).toContain("경고: 빈 셀렉터 정책 1개");
    expect(check.text()).toContain("- (빈 셀렉터)");

    const before = await pub.getBlockNumber();
    const typed = { readKey: () => Promise.resolve(f.operatorKey), ask: () => Promise.resolve("") };
    const refused = collect();
    expect(await runPolicyCli(args(["--run"]), confirm, refused.io, typed)).toBe(2);
    expect(refused.errText()).toContain("--drop-empty-selector");
    expect(await pub.getBlockNumber()).toBe(before);

    const dropped = collect();
    expect(await runPolicyCli(args(["--run", "--drop-empty-selector"]), confirm, dropped.io, typed)).toBe(0);
    expect(dropped.errText()).toBe("");
    const stored = (await pub.readContract({ address: TESTNET.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [proxy] })) as { policies: readonly unknown[] };
    expect(stored.policies).toHaveLength(1);
    const again = collect();
    expect(await runPolicyCli(args([]), {}, again.io)).toBe(0);
  });

  it("--run과 --check를 같이 줄 수 없고, 로컬이 아닌 --rpc는 거절한다", async () => {
    const a = collect();
    expect(await runPolicyCli(["--run", "--check"], {}, a.io)).toBe(2);
    const b = collect();
    expect(await runPolicyCli(["--rpc", "https://rpc.example.com", "--deployment-dir", f.deployDir], {}, b.io)).toBe(2);
    expect(b.errText()).toContain("로컬 노드");
  });
});
