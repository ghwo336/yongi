import { getAddress, isAddress } from "viem";
import type { Address } from "viem";
import { getChainConfig } from "@yongi/shared";
import { join } from "node:path";
import { repoRoot } from "./artifacts";
import { publicClientFor, senderFor } from "./clients";
import type { Io } from "./cli-deploy";
import { resolveProfile } from "./cli-deploy";
import { GuardError, assertRunConfirmed, parseCommonFlags, SecretRedactor, redactingIo, resolveRpc } from "./guards";
import { readServicesFile } from "./services-file";

const TRANSFER_GAS = 21_000n; // 일반 계정끼리 네이티브 전송

type Row = { id: string; address: Address; balance: bigint; amount: bigint };

/**
 * `pnpm services:sweep -- --dry-run|--run --to <테스트 지갑>`. 목 서비스 정산 주소가 받은 테스트넷 돈을 한 곳으로 모은다 (mock-services.md).
 * 목 서비스 키는 키 파일에서 메모리로만 읽고 출력하지 않는다. 잔액에서 전송 수수료를 뺀 만큼만 보내고, 수수료만도 안 되는 주소는 건너뛴다.
 * 기본은 --dry-run (보내지 않는다). --run은 확인 환경 변수가 있어야 한다.
 */
export async function runSweepCli(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, io: Io): Promise<number> {
  const redactor = new SecretRedactor();
  const rio = redactingIo(io, redactor);
  const log = (line: string): void => rio.out(line);
  try {
    const flags = parseCommonFlags(argv, { safeFlag: "dry-run", extra: ["to", "services-file"] });
    const config = getChainConfig(resolveProfile(flags.profile));
    if (flags.mode === "run") assertRunConfirmed("sweep", config, env);
    const rpc = resolveRpc(flags.rpc, config);
    const toRaw = flags.rest.to;
    if (toRaw === undefined || !isAddress(toRaw)) throw new GuardError("--to 에 돈을 모을 테스트 지갑 주소(0x + 40자리)를 줘야 한다");
    const to = getAddress(toRaw);
    const services = readServicesFile(flags.rest["services-file"] ?? join(repoRoot(), "seed", ".keys", "services.json"), redactor);
    if (services.some((s) => s.account.address === to)) throw new GuardError("--to 가 목 서비스 정산 주소 중 하나다");

    const publicClient = publicClientFor(config, rpc.url);
    const chainId = await publicClient.getChainId();
    if (chainId !== config.chainId) throw new Error("노드의 chainId(" + String(chainId) + ")가 설정 값(" + String(config.chainId) + ")과 다르다");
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
