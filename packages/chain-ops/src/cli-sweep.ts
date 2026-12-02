import { getAddress, isAddress, zeroAddress } from "viem";
import type { Address, PublicClient } from "viem";
import { getChainConfig } from "@yongi/shared";
import type { ChainConfig } from "@yongi/shared";
import { publicClientFor, senderFor } from "./clients";
import type { Io } from "./cli-deploy";
import { resolveProfile } from "./cli-deploy";
import { GuardError, assertRunConfirmed, assertTestnetOnly, parseCommonFlags, SecretRedactor, redactingIo, resolveRpc } from "./guards";
import { defaultDeploymentsDir, readDeployment } from "./deployments-file";
import { defaultEnvFile, readMockShopKeys } from "./mock-shop-keys";

const TRANSFER_GAS = 21_000n; // 일반 계정끼리 네이티브 전송

/** 우리가 아는 컨트랙트 주소: 체인 설정의 값과 배포 결과 파일의 값 (라우터, 구현, 에스크로). 받는 주소가 될 수 없다. */
export function knownContractAddresses(config: ChainConfig, deploymentDir: string): Set<string> {
  const known = new Set<string>();
  for (const value of Object.values(config.contracts)) if (value !== null) known.add(value.toLowerCase());
  try {
    const d = readDeployment(deploymentDir, config.chainId, config.profile);
    for (const value of Object.values(d.contracts)) if (value !== undefined) known.add(value.toLowerCase());
  } catch {
    /* 배포 결과 파일이 아직 없으면 설정 값만 */
  }
  return known;
}

/**
 * 받는 주소는 사람이 쓰는 일반 지갑(EOA)이어야 한다. 0 주소, 우리 컨트랙트, 코드가 있는 주소(컨트랙트, 7702 위임 포함)는 거절한다.
 * 코드가 있으면 전송이 21000 gas보다 더 들거나 돈이 컨트랙트에 갇힐 수 있다.
 */
export async function assertSweepRecipient(publicClient: PublicClient, to: Address, known: ReadonlySet<string>): Promise<void> {
  if (to === zeroAddress) throw new GuardError("--to 가 0 주소다 (돈이 사라진다)");
  if (known.has(to.toLowerCase())) throw new GuardError("--to 가 우리 컨트랙트 주소(라우터, 에스크로, 프리컴파일 등)다. 돈을 받는 일반 지갑을 줘야 한다");
  const code = await publicClient.getCode({ address: to });
  if (code !== undefined && code !== "0x") throw new GuardError("--to 에 코드가 있다(컨트랙트거나 위임된 계정). 돈을 받는 일반 지갑(EOA)을 줘야 한다");
}

type Row = { id: string; address: Address; balance: bigint; amount: bigint };

/**
 * `pnpm services:sweep -- --dry-run|--run --to <테스트 지갑>`. 목 서비스 정산 주소가 받은 테스트넷 돈을 한 곳으로 모은다 (mock-services.md).
 * 목 서비스 키는 사람의 apps/api/.env 의 MOCK_SHOP_KEYS(Y-21)에서 메모리로만 읽고 출력하지 않는다. 잔액에서 전송 수수료를 뺀 만큼만 보내고, 수수료만도 안 되는 주소는 건너뛴다.
 * 기본은 --dry-run (보내지 않는다). --run은 확인 환경 변수가 있어야 한다.
 */
export async function runSweepCli(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, io: Io): Promise<number> {
  const redactor = new SecretRedactor();
  const rio = redactingIo(io, redactor);
  const log = (line: string): void => rio.out(line);
  try {
    const flags = parseCommonFlags(argv, { safeFlag: "dry-run", extra: ["to", "env-file", "deployment-dir"] });
    const config = getChainConfig(resolveProfile(flags.profile));
    assertTestnetOnly(config, "sweep");
    if (flags.mode === "run") assertRunConfirmed("sweep", config, env);
    const rpc = resolveRpc(flags.rpc, config);
    const toRaw = flags.rest.to;
    if (toRaw === undefined || !isAddress(toRaw)) throw new GuardError("--to 에 돈을 모을 테스트 지갑 주소(0x + 40자리)를 줘야 한다");
    const to = getAddress(toRaw);
    const services = readMockShopKeys(flags.rest["env-file"] ?? defaultEnvFile(), redactor);
    if (services.some((s) => s.account.address === to)) throw new GuardError("--to 가 목 서비스 정산 주소 중 하나다");

    const publicClient = publicClientFor(config, rpc.url);
    const chainId = await publicClient.getChainId();
    if (chainId !== config.chainId) throw new Error("노드의 chainId(" + String(chainId) + ")가 설정 값(" + String(config.chainId) + ")과 다르다");
    await assertSweepRecipient(publicClient, to, knownContractAddresses(config, flags.rest["deployment-dir"] ?? defaultDeploymentsDir()));
    const fees = await publicClient.estimateFeesPerGas();
    if (fees.maxFeePerGas === undefined || fees.maxPriorityFeePerGas === undefined) throw new Error("수수료 추정을 얻지 못했다");
    const { maxFeePerGas, maxPriorityFeePerGas } = fees;
    const reserve = TRANSFER_GAS * maxFeePerGas;

    const rows: Row[] = [];
    for (const s of services) {
      const balance = await publicClient.getBalance({ address: s.account.address });
      rows.push({ id: s.id, address: s.account.address, balance, amount: balance > reserve ? balance - reserve : 0n });
    }

    log("== 목 서비스 돈 회수 " + (flags.mode === "run" ? "--run: 실제로 보낸다" : "--dry-run: 보내지 않는다") + " ==");
    log("체인: " + config.name + " (chainId " + String(config.chainId) + ") / 받는 지갑: " + to + " / 전송 수수료 예약: " + reserve.toString() + " (atto)");
    for (const r of rows) {
      log(r.id + " " + r.address + " 잔액 " + r.balance.toString() + " -> " + (r.amount > 0n ? "보낼 돈 " + r.amount.toString() : "건너뜀 (수수료보다 적다)"));
    }
    const total = rows.reduce((sum, r) => sum + r.amount, 0n);
    log("합계: " + total.toString() + " (atto)");

    if (flags.mode === "dry-run") {
      log("아무것도 보내지 않았다. 보내려면 --run (확인 환경 변수 필요).");
      return 0;
    }

    for (const r of rows) {
      if (r.amount === 0n) continue;
      const account = services.find((s) => s.id === r.id)?.account;
      if (account === undefined) throw new Error("계정을 찾지 못했다: " + r.id);
      const sender = senderFor(config, rpc.url, account);
      log("보냄: " + r.id + " " + r.address + " -> " + to + " | value " + r.amount.toString() + " | gas " + TRANSFER_GAS.toString());
      const receipt = await sender.send({ label: "sweep " + r.id, to, data: "0x", value: r.amount, gas: TRANSFER_GAS, maxFeePerGas, maxPriorityFeePerGas });
      log("  -> 거래 " + receipt.transactionHash + " 블록 " + receipt.blockNumber.toString());
    }
    log("끝. 남은 잔액:");
    for (const r of rows) log(r.id + " " + (await publicClient.getBalance({ address: r.address })).toString());
    return 0;
  } catch (error) {
    rio.err(error instanceof Error ? error.message : String(error));
    return error instanceof GuardError ? 2 : 1;
  }
}
