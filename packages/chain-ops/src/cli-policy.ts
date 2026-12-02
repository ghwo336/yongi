import { join } from "node:path";
import { encodeFunctionData, getAddress, isAddress, zeroAddress } from "viem";
import type { Address } from "viem";
import { getChainConfig } from "@yongi/shared";
import { publicClientFor, senderFor } from "./clients";
import { OPERATOR_KEY_ENV, resolveProfile } from "./cli-deploy";
import type { Io } from "./cli-deploy";
import { defaultDeploymentsDir, readDeployment, writeDeployment } from "./deployments-file";
import type { Prompts } from "./guards";
import { GuardError, acquireAccount, assertRunConfirmed, parseCommonFlags, SecretRedactor, assertKeySourceAllowed, redactingIo, resolveRpc, ttyPrompts } from "./guards";
import { iPclAbi } from "./pcl-abi";
import { desiredConfig, describePayPolicy, diffPolicies, formatDiff, hasChanges, isEmptySelector, payPolicySet, policyHash } from "./policy";
import type { PolicySet } from "./policy";

type Stored = { _contract: Address; admin: Address; policies: readonly PolicySet[] };

/**
 * `pnpm policy:apply -- --check|--run`. 현재 contractPolicies를 읽어 원하는 값과의 차이를 보여 준다. 기본은 --check (보내지 않는다).
 * --run은 정책 admin(= 처음 바인딩한 운영자) 키가 있어야 하고, 전체 교체라 현재 값 + 우리 pay 정책으로 전체 배열을 다시 만든다.
 * 종료 코드: 0 = 차이 없음(또는 적용 끝), 3 = --check에서 차이 있음, 2 = 거절, 1 = 오류.
 */
export async function runPolicyCli(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, io: Io, prompts: Prompts = ttyPrompts()): Promise<number> {
  const redactor = new SecretRedactor();
  const rio = redactingIo(io, redactor);
  const log = (line: string): void => rio.out(line);
  try {
    const flags = parseCommonFlags(argv, { safeFlag: "check", extra: ["deployment-dir"], bool: ["drop-empty-selector"] });
    if (flags.operator !== undefined && !isAddress(flags.operator)) throw new GuardError("--operator 는 주소(0x + 40자리)여야 한다");
    const config = getChainConfig(resolveProfile(flags.profile));
    if (flags.mode === "run") assertRunConfirmed("policy", config, env);
    const rpc = resolveRpc(flags.rpc, config);
    assertKeySourceAllowed(flags.keyFromEnv, rpc.local);
    const dir = flags.rest["deployment-dir"] ?? defaultDeploymentsDir();
    const deployment = readDeployment(dir, config.chainId, config.profile);
    const proxy = deployment.contracts.errandRouter;
    if (proxy === undefined) throw new GuardError("배포 결과 파일에 errandRouter 주소가 없다");

    const publicClient = publicClientFor(config, rpc.url);
    const chainId = await publicClient.getChainId();
    if (chainId !== config.chainId) throw new Error("노드의 chainId(" + String(chainId) + ")가 설정 값(" + String(config.chainId) + ")과 다르다");

    const read = async (): Promise<Stored> =>
      (await publicClient.readContract({ address: config.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [proxy] })) as Stored;
    const current = await read();
    const admin: Address = current.admin !== zeroAddress ? current.admin : flags.operator !== undefined && isAddress(flags.operator) ? getAddress(flags.operator) : zeroAddress;
    if (admin === zeroAddress) throw new GuardError("현재 정책 admin을 읽지 못했다 (--operator <주소>를 줘야 한다)");
    // 빈 셀렉터 정책은 모든 호출에 걸린다 (운영자 함수 포함). 전체 교체에 실어 유지하지 않는다: 보이고, --run은 사람이 --drop-empty-selector 를 줘야 지운다
    const empties = current.policies.filter(isEmptySelector);
    const wanted = desiredConfig(config, proxy, admin, current.policies.filter((p) => !isEmptySelector(p)));
    const diff = diffPolicies(current.policies, wanted.policies);
    const currentHash = policyHash({ _contract: current._contract === zeroAddress ? proxy : current._contract, admin, policies: current.policies });

    log("== PCL 정책 " + (flags.mode === "run" ? "--run: 적용한다" : "--check: 보지만 보내지 않는다") + " ==");
    log("프록시: " + proxy + " / 정책 admin: " + admin);
    log("현재 정책 해시(체인): " + currentHash);
    const recorded = deployment.policyHash;
    const hashDrift = recorded !== undefined && recorded.toLowerCase() !== currentHash.toLowerCase();
    if (recorded === undefined) log("배포 파일 정책 해시: (없다)");
    else log("배포 파일 정책 해시: " + recorded + (hashDrift ? " <- 체인과 다르다 (누가 바꿨거나 파일이 낡았다)" : " (체인과 같다)"));
    if (empties.length > 0) {
      log("경고: 빈 셀렉터 정책 " + String(empties.length) + "개가 이미 걸려 있다 (모든 호출에 걸린다, 운영자 함수 포함). 전체 교체에 실어 유지하지 않는다.");
    }
    for (const line of describePayPolicy(config, payPolicySet(config))) log("원하는 값: " + line);
    for (const line of formatDiff(diff)) log(line);

    if (flags.mode === "dry-run") {
      if (!hasChanges(diff) && !hashDrift) {
        log("차이 없음.");
        return 0;
      }
      if (!hasChanges(diff) && hashDrift) {
        log("정책 값은 원하는 값과 같지만 체인의 정책 해시가 배포 파일 기록과 다르다 (admin이나 컨트랙트 주소가 바뀌었는지 사람이 확인한 뒤 배포 파일을 고친다).");
        return 3;
      }
      log("차이가 있다. 적용하려면 --run (확인 환경 변수 필요).");
      return 3;
    }

    if (empties.length > 0 && flags.bools["drop-empty-selector"] !== true) {
      throw new GuardError("빈 셀렉터 정책이 걸려 있다. 유지하지 않고 전체 교체하면 지워진다: 지우려면 사람이 확인한 뒤 --drop-empty-selector 를 같이 준다 (아무것도 보내지 않았다)");
    }

    if (!hasChanges(diff)) {
      log("차이가 없어 보낼 것이 없다.");
      return 0;
    }
    const account = await acquireAccount({ keyFromEnv: flags.keyFromEnv, env, envName: OPERATOR_KEY_ENV, redactor, localRpc: rpc.local, prompts, prompt: "정책 admin 키(숨김 입력, 화면에 나오지 않는다): " });
    if (account.address !== admin) throw new GuardError("입력한 키의 주소(" + account.address + ")가 정책 admin(" + admin + ")이 아니다");
    const sender = senderFor(config, rpc.url, account);
    const data = encodeFunctionData({ abi: iPclAbi, functionName: "changeContractPolicies", args: [wanted] });
    log("보냄: changeContractPolicies | to " + config.contracts.pclPrecompile + " | 선택자 " + data.slice(0, 10) + " | 데이터 " + String((data.length - 2) / 2) + "바이트 | 정책 " + String(wanted.policies.length) + "개 (전체 교체)");
    const receipt = await sender.send({ label: "changeContractPolicies", to: config.contracts.pclPrecompile, data });
    log("  -> 거래 " + receipt.transactionHash + " 블록 " + receipt.blockNumber.toString());
    const after = await read();
    if (hasChanges(diffPolicies(after.policies, wanted.policies))) throw new Error("적용 뒤 다시 읽어 보니 원하는 값과 다르다");
    const hash = policyHash({ _contract: after._contract, admin: after.admin, policies: after.policies });
    writeDeployment(dir, { ...deployment, policyHash: hash, blocks: { ...(deployment.blocks ?? {}), policies: Number(receipt.blockNumber) } });
    log("적용 끝. 정책 해시 " + hash + " (" + join(dir, "...") + " 갱신)");
    return 0;
  } catch (error) {
    rio.err(error instanceof Error ? error.message : String(error));
    return error instanceof GuardError ? 2 : 1;
  }
}
