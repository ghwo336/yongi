import { existsSync } from "node:fs";
import { join } from "node:path";
import { getAddress, isAddress, zeroAddress } from "viem";
import type { Address } from "viem";
import { CHAIN_CONFIGS, MockServiceId, deploymentFileName, getChainConfig } from "@yongi/shared";
import type { ChainProfile, Deployment } from "@yongi/shared";
import { loadArtifact } from "./artifacts";
import { publicClientFor, senderFor } from "./clients";
import { clearProgress, defaultDeploymentsDir, readDeployment, readProgress, writeDeployment, writeProgress } from "./deployments-file";
import { executeDeploy, planLines, preflight } from "./deploy";
import type { ServicePayee } from "./deploy";
import type { Prompts } from "./guards";
import { GuardError, acquireAccount, assertRunConfirmed, parseCommonFlags, SecretRedactor, assertKeySourceAllowed, assertTestnetOnly, confirmYes, redactingIo, resolveRpc, ttyPrompts } from "./guards";
import { withLocalSnapshot } from "./local-node";

export type Io = { out(line: string): void; err(line: string): void };

export const OPERATOR_KEY_ENV = "YONGI_OPERATOR_KEY";

function requireAddress(raw: string | undefined, flag: string): Address {
  if (raw === undefined || !isAddress(raw)) throw new GuardError("--" + flag + " 에 주소(0x + 40자리)를 줘야 한다");
  return getAddress(raw);
}

export function resolveProfile(raw: string | undefined): ChainProfile {
  if (raw === undefined) return getChainConfig().profile;
  if (!Object.hasOwn(CHAIN_CONFIGS, raw)) throw new GuardError("모르는 프로필: " + raw + " (있는 것: " + Object.keys(CHAIN_CONFIGS).join(", ") + ")");
  return raw as ChainProfile;
}

/**
 * 중간에 멈췄을 때의 복구 안내 ("프록시는 있는데 정책 admin이 없다" 포함). 오류 때 사람에게 그대로 보여 준다.
 */
export const RECOVERY_TEXT = [
  "복구 방법 (거래는 되돌릴 수 없으니 먼저 읽어 본다):",
  "  1. 같은 명령에 --resume 을 붙여 이어서 한다. 파일의 주소를 체인에서 다시 읽어 확인하고 끝난 단계는 건너뛴다.",
  "  2. 프록시는 만들어졌는데 정책 admin이 비어 있거나 정책이 안 걸렸다면(3단계 실패): 정책만 따로 걸 수 있다.",
  "     pnpm policy:apply -- --run --operator <운영자 주소>  (YONGI_CONFIRM_BROADCAST=policy:<체인 ID>:<프로필>, 운영자 키는 숨김 입력). 그 뒤 --resume.",
  "  3. 정책 admin이 운영자가 아닌 다른 주소라면 그 프록시는 버리고 새로 배포한다 (파일과 표지를 사람이 치운 뒤).",
  "  4. 거래를 보낸 뒤 기록 전에 멈췄다면 그 구현, 프록시, 에스크로 주소는 기록에 없다. 거래 해시로 탐색기에서 찾는다 (프록시는 못 찾으면 고아가 되고 새로 만든다).",
].join("\n");

/**
 * `--service-payee <서비스 id>=<주소>` (여러 번). 배포는 키를 받지 않고 주소만 받는다 (Y-21).
 * 목 서비스 id 셋이 빠짐없이, 한 번씩, 0 주소가 아닌 주소로 와야 한다.
 */
export function parseServicePayees(raw: readonly string[]): ServicePayee[] {
  const known = MockServiceId.options as readonly string[];
  const byId = new Map<string, Address>();
  for (const item of raw) {
    const eq = item.indexOf("=");
    const id = eq < 0 ? item : item.slice(0, eq);
    const addr = eq < 0 ? "" : item.slice(eq + 1);
    if (!known.includes(id)) throw new GuardError("--service-payee 의 서비스 id를 모른다: " + id + " (있는 것: " + known.join(", ") + ")");
    if (!isAddress(addr)) throw new GuardError("--service-payee " + id + " 에 주소(0x + 40자리)를 줘야 한다: --service-payee " + id + "=0x...");
    const address = getAddress(addr);
    if (address === zeroAddress) throw new GuardError("--service-payee " + id + " 가 0 주소다");
    if (byId.has(id)) throw new GuardError("--service-payee " + id + " 를 두 번 줬다");
    byId.set(id, address);
  }
  const missing = known.filter((id) => !byId.has(id));
  if (missing.length > 0) throw new GuardError("--service-payee 가 빠졌다: " + missing.join(", ") + " (서비스마다 --service-payee <id>=<주소>)");
  return known.map((id) => ({ id, payee: byId.get(id) as Address }));
}

/**
 * `pnpm contracts:deploy:testnet -- --dry-run|--run`.
 * 기본은 --dry-run (보내지 않는다). --run은 확인 환경 변수와 숨김 키 입력이 있어야 한다.
 */
export async function runDeployCli(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, io: Io, prompts: Prompts = ttyPrompts()): Promise<number> {
  const redactor = new SecretRedactor();
  const rio = redactingIo(io, redactor);
  const log = (line: string): void => rio.out(line);
  let partialWritten = false; // 부분 배포 기록을 썼으면 오류 때 복구 안내를 함께 보인다
  try {
    const flags = parseCommonFlags(argv, { safeFlag: "dry-run", extra: ["escrow-operator", "resolver", "out-dir"], multi: ["service-payee"], bool: ["resume", "skip-confirm-local-test"] });
    const config = getChainConfig(resolveProfile(flags.profile));
    assertTestnetOnly(config, "deploy");
    if (flags.mode === "run") assertRunConfirmed("deploy", config, env);
    const rpc = resolveRpc(flags.rpc, config);
    assertKeySourceAllowed(flags.keyFromEnv, rpc.local);
    const escrowOperator = requireAddress(flags.rest["escrow-operator"], "escrow-operator");
    const resolver = flags.rest.resolver === undefined ? escrowOperator : requireAddress(flags.rest.resolver, "resolver");
    const services = parseServicePayees(flags.many["service-payee"] ?? []);

    const outDir = flags.rest["out-dir"] ?? defaultDeploymentsDir();
    const outFile = join(outDir, deploymentFileName(config.chainId, config.profile));
    const resume = flags.bools.resume === true;
    if (resume && flags.mode !== "run") throw new GuardError("--resume은 --run과 같이만 쓴다");
    let resumeFrom: Deployment | undefined;
    if (flags.mode === "run") {
      const progress = readProgress(outDir, config.chainId, config.profile);
      if (existsSync(outFile) && progress === undefined) {
        throw new GuardError("배포 결과 파일이 이미 있다: " + outFile + " (끝난 배포다. 다시 배포하려면 사람이 파일을 치운 뒤)");
      }
      if (progress !== undefined && !resume) {
        throw new GuardError(
          "끝나지 않은 배포 기록이 있다 (마지막으로 끝난 단계 " + progress.lastCompletedStep + "): " + outFile + "\n" + RECOVERY_TEXT + "\n이어서 하려면 --resume",
        );
      }
      if (progress === undefined && resume) throw new GuardError("이어갈 부분 배포 기록이 없다 (" + outFile + ")");
      if (progress !== undefined) resumeFrom = readDeployment(outDir, config.chainId, config.profile);
    }

    const account = flags.mode === "run"
      ? await acquireAccount({ keyFromEnv: flags.keyFromEnv, env, envName: OPERATOR_KEY_ENV, redactor, localRpc: rpc.local, prompts, prompt: "운영자 키(숨김 입력, 화면에 나오지 않는다): " })
      : undefined;
    const operator = account?.address ?? requireAddress(flags.operator, "operator");
    if (account !== undefined && flags.operator !== undefined && requireAddress(flags.operator, "operator") !== account.address) {
      throw new GuardError("--operator 주소가 입력한 키의 주소와 다르다");
    }

    const publicClient = publicClientFor(config, rpc.url);
    const router = loadArtifact("ErrandRouter");
    const escrow = loadArtifact("MarketEscrow");
    const base = { config, publicClient, router, escrow, services, escrowOperator, resolver, local: rpc.local, log };

    log("== 배포 계획 (" + (flags.mode === "run" ? "--run: 실제로 보낸다" : "--dry-run: 보내지 않는다") + ") ==");
    for (const line of planLines(base, operator)) log(line);

    if (flags.mode === "dry-run") {
      if (rpc.local) {
        log("== 로컬 노드 시뮬레이션 (운영자를 가장해 돌려 보고 되돌린다) ==");
        const sender = senderFor(config, rpc.url, operator);
        const result = await withLocalSnapshot(publicClient, operator, () => executeDeploy({ ...base, sender }));
        log("== 시뮬레이션 성공 (되돌렸다). 기록될 값: ==");
        log(JSON.stringify(result.deployment, null, 2));
      } else {
        log("== 읽기만 하는 사전 점검 ==");
        await preflight({ ...base, sender: { address: operator, send: () => Promise.reject(new Error("dry-run은 보내지 않는다")) } });
        log("사전 점검 통과. 아무것도 보내지 않았다. 보내려면 --run (확인 환경 변수 필요).");
      }
      return 0;
    }

    if (account === undefined) throw new GuardError("키가 없다");
    await confirmYes({ prompts, skipForLocalTest: flags.bools["skip-confirm-local-test"] === true, localRpc: rpc.local });
    const sender = senderFor(config, rpc.url, account);
    const result = await executeDeploy({
      ...base,
      sender,
      ...(resumeFrom === undefined ? {} : { resume: resumeFrom }),
      onProgress: (partial, step) => {
        writeDeployment(outDir, partial);
        partialWritten = true;
        writeProgress(outDir, config.chainId, config.profile, step);
      },
    });
    const file = writeDeployment(outDir, result.deployment);
    clearProgress(outDir, config.chainId, config.profile);
    log("== 끝 ==");
    log("배포 결과를 썼다: " + file);
    log(JSON.stringify(result.deployment, null, 2));
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rio.err(message);
    if (partialWritten && !(error instanceof GuardError)) rio.err(RECOVERY_TEXT);
    return error instanceof GuardError ? 2 : 1;
  }
}
