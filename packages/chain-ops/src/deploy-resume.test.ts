import { existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { MockServiceId, TESTNET, errandRouterAbi, marketEscrowAbi, onchainServiceId } from "@yongi/shared";
import type { Deployment } from "@yongi/shared";
import { loadArtifact } from "./artifacts";
import { publicClientFor, senderFor } from "./clients";
import type { Sender } from "./clients";
import { OPERATOR_KEY_ENV, runDeployCli } from "./cli-deploy";
import { runPolicyCli } from "./cli-policy";
import { executeDeploy } from "./deploy";
import type { DeployContext, DeployStep } from "./deploy";
import { progressFileName, readDeployment, readProgress, writeDeployment, writeProgress } from "./deployments-file";
import { confirmationValue } from "./guards";
import { iPclAbi } from "./pcl-abi";
import { policyHash } from "./policy";
import { createFixture, payeeArgsFor } from "./testing/fixture";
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

/** n번째 거래에서 멈추는 보내는 쪽. before: 보내기 전에 죽는다. after: 체인에는 들어갔는데 기록 전에 죽는다. */
function flaky(real: Sender, failAt: number, mode: "before" | "after"): Sender {
  let n = 0;
  return {
    address: real.address,
    async send(tx) {
      n += 1;
      if (n === failAt && mode === "before") throw new Error("시험: 보내기 전에 중단");
      const receipt = await real.send(tx);
      if (n === failAt) throw new Error("시험: 체인에 들어간 뒤 기록 전에 중단");
      return receipt;
    },
  };
}

describe.skipIf(!canRun)("배포 이어서 하기 (로컬 anvil, 테스트넷 RPC 없음)", () => {
  let f: Fixture;
  const services = (): { id: string; payee: `0x${string}` }[] =>
    MockServiceId.options.map((id) => ({ id, payee: privateKeyToAccount(f.serviceKeys[id] as `0x${string}`).address }));
  const ctxFor = (sender: Sender, extra: Partial<DeployContext> = {}): DeployContext => ({
    config: TESTNET,
    publicClient: publicClientFor(TESTNET, f.anvil.url),
    sender,
    router: loadArtifact("ErrandRouter"),
    escrow: loadArtifact("MarketEscrow"),
    services: services(),
    escrowOperator: f.escrowOperator,
    resolver: f.escrowOperator,
    local: true,
    log: () => undefined,
    ...extra,
  });
  const realSender = (): Sender => senderFor(TESTNET, f.anvil.url, privateKeyToAccount(f.operatorKey));

  beforeAll(async () => {
    f = await createFixture();
  });
  afterAll(async () => {
    await f.stop();
  });

  async function assertComplete(d: Deployment): Promise<void> {
    const pub = publicClientFor(TESTNET, f.anvil.url);
    const router = d.contracts.errandRouter;
    const escrow = d.contracts.marketEscrow;
    if (router === undefined || escrow === undefined) throw new Error("주소 없음");
    expect(await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "owner" })).toBe(getAddress(f.operator));
    const stored = (await pub.readContract({ address: TESTNET.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [router] })) as {
      _contract: `0x${string}`;
      admin: `0x${string}`;
      policies: readonly { templateId: string; policy: `0x${string}`; selector: `0x${string}` }[];
    };
    expect(stored.admin).toBe(getAddress(f.operator));
    expect(stored.policies).toHaveLength(1);
    expect(policyHash(stored)).toBe(d.policyHash);
    for (const s of services()) {
      const got = (await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "services", args: [onchainServiceId(s.id) as `0x${string}`] })) as readonly [string, boolean];
      expect(got[0]).toBe(s.payee);
      expect(got[1]).toBe(true);
    }
    const market = (await pub.readContract({ address: router, abi: errandRouterAbi, functionName: "services", args: [onchainServiceId("market") as `0x${string}`] })) as readonly [string, boolean];
    expect(market[0]).toBe(escrow);
    expect(await pub.readContract({ address: escrow, abi: marketEscrowAbi, functionName: "router" })).toBe(router);
    expect(await pub.readContract({ address: escrow, abi: marketEscrowAbi, functionName: "operator" })).toBe(getAddress(f.escrowOperator));
  }

  // 새 배포의 거래 순서: 구현, 프록시, 정책, 목 서비스마다 하나씩, 에스크로, market 등록
  const N = MockServiceId.options.length;
  const SEND_STEPS = ["구현", "프록시", "정책", ...MockServiceId.options.map((id) => "서비스 " + id), "에스크로", "market"];
  const ESCROW_AT = 4 + N;
  const MARKET_AT = 5 + N;

  for (const mode of ["before", "after"] as const) {
    for (let failAt = 1; failAt <= SEND_STEPS.length; failAt += 1) {
      it(`${SEND_STEPS[failAt - 1] as string} 거래 ${mode === "before" ? "보내기 전" : "체인에 들어간 뒤 기록 전"}에 멈춰도 --resume 과 같은 방식으로 이어서 끝낸다`, async () => {
        let partial: Deployment | undefined;
        let lastStep: DeployStep | undefined;
        await expect(
          executeDeploy(ctxFor(flaky(realSender(), failAt, mode), { onProgress: (p, s) => ((partial = p), (lastStep = s)) })),
        ).rejects.toThrow(/시험/);
        // 1번 거래에서 멈추면 끝난 단계가 없다 (기록 없음 = 처음부터)
        if (failAt === 1) expect(partial).toBeUndefined();
        else expect(lastStep).toBeDefined();

        const result = await executeDeploy(ctxFor(realSender(), partial === undefined ? {} : { resume: partial }));
        await assertComplete(result.deployment);

        const resentLabels = Object.keys(result.txHashes);
        if (failAt > 1 && partial !== undefined) {
          // 기록된 구현은 다시 만들지 않는다
          expect(result.deployment.contracts.errandRouterImpl).toBe(partial.contracts.errandRouterImpl);
          expect(resentLabels.some((l) => l.startsWith("1 "))).toBe(false);
        }
        if (mode === "after" && failAt === 3) {
          // 정책은 체인에 이미 걸려 있으니 읽어 확인만 하고 다시 보내지 않는다
          expect(resentLabels.some((l) => l.startsWith("3 "))).toBe(false);
        }
        if (mode === "after" && failAt >= 4 && failAt < ESCROW_AT) {
          // 이미 등록된 서비스는 건너뛴다: 다시 보낸 등록 거래는 남은 서비스 수 이하
          const regs = resentLabels.filter((l) => l.startsWith("5 registerService"));
          expect(regs.length).toBe(N - (failAt - 3));
        }
        if (mode === "after" && failAt === MARKET_AT) {
          expect(resentLabels.some((l) => l.includes("registerService market"))).toBe(false);
        }
        if (failAt >= 2 && partial?.contracts.errandRouter !== undefined && !(mode === "after" && failAt === 2)) {
          expect(result.deployment.contracts.errandRouter).toBe(partial.contracts.errandRouter);
          expect(resentLabels.some((l) => l.startsWith("2 "))).toBe(false);
        }
      });
    }
  }

  it("에스크로를 기록한 뒤 인자가 달라지면(다른 operator) 이어가지 않고 거절한다", async () => {
    let partial: Deployment | undefined;
    await expect(executeDeploy(ctxFor(flaky(realSender(), MARKET_AT, "before"), { onProgress: (p) => (partial = p) }))).rejects.toThrow(/시험/);
    expect(partial?.contracts.marketEscrow).toBeDefined();
    const other = privateKeyToAccount(("0x" + "11".repeat(32)) as `0x${string}`).address;
    await expect(executeDeploy(ctxFor(realSender(), { escrowOperator: other, ...(partial === undefined ? {} : { resume: partial }) }))).rejects.toThrow(/다르다/);
  });

  it("기록의 주소에 코드가 없으면 (다른 체인 기록) 이어가지 않는다", async () => {
    const bogus: Deployment = {
      chainId: TESTNET.chainId,
      profile: TESTNET.profile,
      contracts: { errandRouterImpl: "0x" + "ab".repeat(20), errandRouter: "0x" + "cd".repeat(20) } as Deployment["contracts"],
    };
    // 구현은 코드가 없어 다시 배포하고, 프록시 주소는 코드가 없어 거절한다
    await expect(executeDeploy(ctxFor(realSender(), { resume: bogus }))).rejects.toThrow(/코드가 없다/);
  });

  describe("CLI --resume", () => {
    const confirm = { YONGI_CONFIRM_BROADCAST: confirmationValue("deploy", TESTNET) };
    const env = { ...confirm, [OPERATOR_KEY_ENV]: "" };
    const cliArgs = (outDir: string, extra: string[]): string[] => [
      "--run",
      "--key-from-env",
      "--skip-confirm-local-test",
      "--rpc",
      f.anvil.url,
      "--escrow-operator",
      f.escrowOperator,
      ...payeeArgsFor(f.serviceKeys),
      "--out-dir",
      outDir,
      ...extra,
    ];

    it("정책 단계에서 멈춘 배포: 기록이 있으면 --resume 없이는 거절하고 복구 안내를 보이고, --resume 으로 끝내면 표지를 지운다", async () => {
      const outDir = join(f.dir, "cli-resume");
      let partial: Deployment | undefined;
      await expect(
        executeDeploy(
          ctxFor(flaky(realSender(), 3, "before"), {
            onProgress: (p, step) => {
              partial = p;
              writeDeployment(outDir, p);
              writeProgress(outDir, TESTNET.chainId, TESTNET.profile, step);
            },
          }),
        ),
      ).rejects.toThrow(/시험/);
      expect(partial?.contracts.errandRouter).toBeDefined();
      expect(readProgress(outDir, TESTNET.chainId, TESTNET.profile)?.lastCompletedStep).toBe("proxy");

      const e = { ...env, [OPERATOR_KEY_ENV]: f.operatorKey };
      const refused = collect();
      expect(await runDeployCli(cliArgs(outDir, []), e, refused.io)).toBe(2);
      expect(refused.errText()).toContain("--resume");
      expect(refused.errText()).toContain("policy:apply");
      expect(refused.errText()).toContain("--operator");
      expect(refused.text()).toBe("");

      // "프록시는 있는데 정책 admin이 없다": policy:apply 로 정책만 먼저 건다
      const pub = publicClientFor(TESTNET, f.anvil.url);
      const router = partial?.contracts.errandRouter as `0x${string}`;
      const before = (await pub.readContract({ address: TESTNET.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [router] })) as { admin: string };
      expect(before.admin).toBe("0x" + "0".repeat(40));
      const pol = collect();
      const typed = { readKey: () => Promise.resolve(f.operatorKey), ask: () => Promise.resolve("") };
      expect(
        await runPolicyCli(["--run", "--rpc", f.anvil.url, "--deployment-dir", outDir, "--operator", f.operator], { YONGI_CONFIRM_BROADCAST: confirmationValue("policy", TESTNET) }, pol.io, typed),
      ).toBe(0);
      expect(pol.errText()).toBe("");

      const resumed = collect();
      expect(await runDeployCli(cliArgs(outDir, ["--resume"]), e, resumed.io)).toBe(0);
      expect(resumed.errText()).toBe("");
      expect(resumed.text()).toContain("이어서 한다");
      expect(resumed.text()).toContain("건너뜀: 3 정책");
      expect(existsSync(join(outDir, progressFileName(TESTNET.chainId, TESTNET.profile)))).toBe(false);
      await assertComplete(readDeployment(outDir, TESTNET.chainId, TESTNET.profile));

      // 끝난 배포는 --resume 이 있어도 다시 하지 않는다
      const again = collect();
      expect(await runDeployCli(cliArgs(outDir, []), e, again.io)).toBe(2);
      expect(again.errText()).toContain("이미 있다");
      const noRecord = collect();
      expect(await runDeployCli(cliArgs(outDir, ["--resume"]), e, noRecord.io)).toBe(2);
      expect(noRecord.errText()).toContain("끝난 배포다");
    });

    it("--resume 은 기록이 없으면 거절하고, --run 없이는 쓰지 못한다", async () => {
      const e = { ...env, [OPERATOR_KEY_ENV]: f.operatorKey };
      const a = collect();
      expect(await runDeployCli(cliArgs(join(f.dir, "never-resume"), ["--resume"]), e, a.io)).toBe(2);
      expect(a.errText()).toContain("이어갈 부분 배포 기록이 없다");
      const b = collect();
      const argv = ["--resume", "--rpc", f.anvil.url, "--operator", f.operator, "--escrow-operator", f.escrowOperator, ...payeeArgsFor(f.serviceKeys)];
      expect(await runDeployCli(argv, {}, b.io)).toBe(2);
      expect(b.errText()).toContain("--run");
    });
  });
});
