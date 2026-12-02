import { spawnSync } from "node:child_process";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { MockServiceId, TESTNET } from "@yongi/shared";
import { knownContractAddresses, runSweepCli } from "./cli-sweep";
import { readDeployment } from "./deployments-file";
import { publicClientFor } from "./clients";
import { confirmationValue } from "./guards";
import { rpcCall } from "./testing/anvil";
import { createFixture, deployOnFixture, writeEnvFile } from "./testing/fixture";
import type { Fixture } from "./testing/fixture";

const canRun = spawnSync("anvil", ["--version"], { stdio: "ignore" }).status === 0;

function collect(): { io: { out(l: string): void; err(l: string): void }; text(): string; errText(): string } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (l) => out.push(l), err: (l) => err.push(l) }, text: () => out.join("\n"), errText: () => err.join("\n") };
}

describe.skipIf(!canRun)("services:sweep (로컬 anvil, 테스트넷 RPC 없음)", () => {
  let f: Fixture;
  const dest = privateKeyToAccount(generatePrivateKey()).address; // 받는 지갑 (일회용 주소, 키는 버렸다)
  const ids = MockServiceId.options;
  const addr = (id: string): `0x${string}` => privateKeyToAccount(f.serviceKeys[id] as `0x${string}`).address;
  const hex = (v: bigint): string => "0x" + v.toString(16);
  const confirm = { YONGI_CONFIRM_BROADCAST: confirmationValue("sweep", TESTNET) };
  const args = (extra: string[]): string[] => ["--rpc", f.anvil.url, "--env-file", f.envFile, "--to", dest, ...extra];

  beforeAll(async () => {
    f = await createFixture();
    // 서비스 넷의 잔액: 넉넉, 넉넉, 수수료보다 적게, 0
    await rpcCall(f.anvil.url, "anvil_setBalance", [addr(ids[0] as string), hex(5n * 10n ** 18n)]);
    await rpcCall(f.anvil.url, "anvil_setBalance", [addr(ids[1] as string), hex(2n * 10n ** 18n + 12345n)]);
    await rpcCall(f.anvil.url, "anvil_setBalance", [addr(ids[2] as string), hex(1000n)]);
  });
  afterAll(async () => {
    await f.stop();
  });

  async function balance(a: `0x${string}`): Promise<bigint> {
    return await publicClientFor(TESTNET, f.anvil.url).getBalance({ address: a });
  }

  it("--dry-run(기본)은 표만 보이고 아무것도 옮기지 않으며 키를 출력하지 않는다", async () => {
    const before = await Promise.all(ids.map((id) => balance(addr(id))));
    const c = collect();
    expect(await runSweepCli(args([]), {}, c.io)).toBe(0);
    expect(c.errText()).toBe("");
    expect(c.text()).toContain("--dry-run: 보내지 않는다");
    expect(c.text()).toContain("건너뜀");
    for (const id of ids) expect(c.text()).toContain(addr(id));
    for (const key of Object.values(f.serviceKeys)) expect(c.text()).not.toContain(key.slice(2));
    expect(await Promise.all(ids.map((id) => balance(addr(id))))).toEqual(before);
    expect(await balance(dest)).toBe(0n);
  });

  it("--run은 확인 환경 변수가 없으면 거절하고 아무것도 옮기지 않는다", async () => {
    const c = collect();
    expect(await runSweepCli(args(["--run"]), {}, c.io)).toBe(2);
    expect(c.errText()).toContain("YONGI_CONFIRM_BROADCAST");
    expect(await balance(dest)).toBe(0n);
  });

  it("--to가 없거나 목 서비스 주소거나, 키 파일이 느슨하거나, 로컬이 아닌 --rpc면 거절한다", async () => {
    const run = async (argv: string[]): Promise<{ code: number; err: string }> => {
      const c = collect();
      return { code: await runSweepCli(argv, confirm, c.io), err: c.errText() };
    };
    expect((await run(["--rpc", f.anvil.url, "--env-file", f.envFile])).code).toBe(2);
    const self = await run(["--rpc", f.anvil.url, "--env-file", f.envFile, "--to", addr(ids[0] as string)]);
    expect(self.code).toBe(2);
    expect(self.err).toContain("정산 주소");
    const loose = writeEnvFile(join(f.dir, "loose"), f.serviceKeys);
    chmodSync(loose, 0o644);
    expect((await run(["--rpc", f.anvil.url, "--env-file", loose, "--to", dest])).err).toContain("0600");
    expect((await run(["--rpc", "https://rpc.example.com", "--env-file", f.envFile, "--to", dest])).err).toContain("로컬 노드");
  });

  it("받는 주소가 컨트랙트(코드 있음)거나 0 주소거나 우리 컨트랙트면 --run도 --dry-run도 거절한다", async () => {
    const before = await Promise.all(ids.map((id) => balance(addr(id))));
    const withCode = privateKeyToAccount(generatePrivateKey()).address;
    await rpcCall(f.anvil.url, "anvil_setCode", [withCode, "0x6000600055"]); // 아무 컨트랙트 코드
    const delegated = privateKeyToAccount(generatePrivateKey()).address;
    await rpcCall(f.anvil.url, "anvil_setCode", [delegated, "0xef0100" + "11".repeat(20)]); // 7702 위임 모양
    const cases: Array<[string, string, RegExp]> = [
      [withCode, "코드가 있", /코드가 있다/],
      [delegated, "위임", /코드가 있다/],
      ["0x" + "0".repeat(40), "0 주소", /0 주소/],
      [TESTNET.contracts.pclPrecompile, "프리컴파일", /우리 컨트랙트/],
      [TESTNET.contracts.identityRegistry, "레지스트리", /우리 컨트랙트/],
    ];
    for (const [to, label, re] of cases) {
      for (const mode of [[], ["--run"]]) {
        const c = collect();
        const code = await runSweepCli(["--rpc", f.anvil.url, "--env-file", f.envFile, "--deployment-dir", f.deployDir, "--to", to, ...mode], confirm, c.io);
        expect(code, label).toBe(2);
        expect(c.errText(), label).toMatch(re);
      }
    }
    expect(await Promise.all(ids.map((id) => balance(addr(id))))).toEqual(before);
  });

  it("배포 결과 파일에 있는 라우터와 에스크로도 받는 주소로 거절한다", async () => {
    expect(await deployOnFixture(f)).toBe(0);
    const d = readDeployment(f.deployDir, TESTNET.chainId, TESTNET.profile);
    for (const to of [d.contracts.errandRouter, d.contracts.marketEscrow, d.contracts.errandRouterImpl]) {
      const c = collect();
      expect(await runSweepCli(["--rpc", f.anvil.url, "--env-file", f.envFile, "--deployment-dir", f.deployDir, "--to", to as string], confirm, c.io)).toBe(2);
      expect(c.errText()).toMatch(/우리 컨트랙트|코드가 있다/);
    }
    // 알려진 주소 검사만 따로 (코드 검사보다 먼저 걸리는지)
    expect(knownContractAddresses(TESTNET, f.deployDir).has((d.contracts.errandRouter as string).toLowerCase())).toBe(true);
  });

  it("--run은 잔액에서 수수료를 뺀 만큼 모으고, 수수료보다 적은 주소와 빈 주소는 건너뛴다", async () => {
    const before = await Promise.all(ids.map((id) => balance(addr(id))));
    const c = collect();
    const code = await runSweepCli(args(["--run"]), confirm, c.io);
    expect(c.errText()).toBe("");
    expect(code).toBe(0);
    for (const key of Object.values(f.serviceKeys)) expect(c.text()).not.toContain(key.slice(2));
    expect(c.text()).toContain("보냄: " + ids[0]);
    expect(c.text()).toMatch(/-> 거래 0x[0-9a-f]{64} 블록/); // 거래 해시는 가리지 않는다
    for (const key of Object.values(f.serviceKeys)) expect(c.text().toLowerCase()).not.toContain(key.slice(2).toLowerCase());
    const after = await Promise.all(ids.map((id) => balance(addr(id))));
    // 넉넉했던 둘은 거의 비었다 (수수료 예약과 실제 수수료의 차이만 남는다)
    expect(after[0] as bigint).toBeLessThan(10n ** 15n);
    expect(after[1] as bigint).toBeLessThan(10n ** 15n);
    // 수수료보다 적은 것과 빈 것은 그대로
    expect(after[2]).toBe(before[2]);
    expect(after[3]).toBe(before[3]);
    const received = await balance(dest);
    const spent = (before[0] as bigint) - (after[0] as bigint) + ((before[1] as bigint) - (after[1] as bigint));
    expect(received).toBeGreaterThan(0n);
    expect(received).toBeLessThanOrEqual(spent); // 받은 돈 + 수수료 = 나간 돈
    expect(spent - received).toBeLessThan(10n ** 15n);
  });
});
