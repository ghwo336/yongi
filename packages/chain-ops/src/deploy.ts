import { decodeEventLog, encodeAbiParameters, encodeDeployData, encodeFunctionData, getAddress, zeroAddress } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { errandRouterAbi, marketEscrowAbi, onchainServiceId } from "@yongi/shared";
import type { ChainConfig, Deployment } from "@yongi/shared";
import type { Artifact } from "./artifacts";
import type { Sender } from "./clients";
import { iPclAbi } from "./pcl-abi";
import { REQUIRED_TEMPLATES, desiredConfig, describePayPolicy, diffPolicies, hasChanges, payPolicySet, policyHash } from "./policy";
import type { PolicySet } from "./policy";

/**
 * 테스트넷 배포 순서 (docs/wiki/tech/contracts/pcl-policies.md "배포 순서", escrow.md, mock-services.md):
 *  1 ErrandRouter 구현 배포
 *  2 deployPclProxy(UUPS) 한 거래로 프록시와 initialize(owner, identityRegistry)
 *  3 같은 운영자 키로 바로 changeContractPolicies (남이 먼저 admin을 잡지 못하게)
 *  4 contractPolicies 다시 읽어 확인, 정책 해시
 *  5 목 서비스 registerService (정산 주소는 목 서비스 키에서 나온 주소)
 *  6 MarketEscrow 배포 (운영자, 판정자 주소를 생성자에), 서비스 market 등록
 */
export type ServicePayee = { id: string; payee: Address };

export type DeployContext = {
  config: ChainConfig;
  publicClient: PublicClient;
  sender: Sender;
  router: Artifact;
  escrow: Artifact;
  services: readonly ServicePayee[];
  escrowOperator: Address;
  resolver: Address;
  /** 로컬 시뮬레이션이면 true: 8004 레지스트리 코드 검사를 건너뛴다 (로컬 노드에는 없다). */
  local: boolean;
  log: (line: string) => void;
  /** 단계 하나가 끝날 때마다 지금까지의 결과(부분 배포 기록)와 방금 끝난 단계. 사람이 중간에 멈춰도 주소를 잃지 않게. */
  onProgress?: (partial: Deployment, step: DeployStep) => void;
  /** 이어서 하기: 이전에 멈춘 부분 배포 기록. 주소는 체인에서 다시 읽어 확인하고 끝난 단계는 건너뛴다. */
  resume?: Deployment;
};

/** 끝난 단계 표시 (부분 배포 기록 옆의 단계 표지에 남는다). 순서대로다. */
export const DEPLOY_STEPS = ["impl", "proxy", "policy", "services", "escrow", "market"] as const;
export type DeployStep = (typeof DEPLOY_STEPS)[number];

export type DeployResult = { deployment: Deployment; txHashes: Record<string, Hex> };

/**
 * 계획과 거래 이름이 같은 번호를 쓰도록 한 곳에서 정한다 (서비스 수와 상관없이 고정).
 * 4번은 거래 없이 읽기만 한다. 5번은 목 서비스마다 거래 하나씩(같은 번호 5)이다.
 */
export const STEP_NO = { impl: 1, proxy: 2, policy: 3, read: 4, services: 5, escrow: 6, market: 7 } as const;

/** 보내기 전에 보여 주는 계획 (앞 단계 결과가 필요한 값은 자리 이름으로 쓴다). */
export function planLines(ctx: Pick<DeployContext, "config" | "services" | "escrowOperator" | "resolver">, operator: Address): string[] {
  const c = ctx.config;
  const lines = [
    "체인: " + c.name + " (chainId " + String(c.chainId) + ", 프로필 " + c.profile + ")",
    "운영자(소유자, 정책 admin): " + operator,
    "1. ErrandRouter 구현 배포 (생성 코드, 생성자 인자 없음)",
    "2. IPcl.deployPclProxy(UUPS, 0, abi.encode(<1의 구현 주소>, initialize(" + operator + ", " + c.contracts.identityRegistry + "))) -> to " + c.contracts.pclPrecompile,
    "3. IPcl.changeContractPolicies({_contract: <2의 프록시>, admin: " + operator + ", policies: 현재 값 + pay 정책}) -> to " + c.contracts.pclPrecompile,
    ...describePayPolicy(c, payPolicySet(c)).map((l) => "   걸리는 정책 " + l),
    "   (이미 걸린 다른 선택자의 정책은 그대로 두고 pay 선택자만 바꾼다. 빈 선택자 정책이 있으면 멈춘다)",
    "4. contractPolicies(<프록시>) 읽어 확인, 정책 해시 기록 (거래 없음)",
  ];
  for (const s of ctx.services) {
    lines.push(String(STEP_NO.services) + ". 프록시.registerService(" + s.id + " = " + onchainServiceId(s.id) + ", payee " + s.payee + ")");
  }
  lines.push(
    String(STEP_NO.escrow) + ". MarketEscrow 배포(owner " + operator + ", router <프록시>, operator " + ctx.escrowOperator + ", resolver " + ctx.resolver + ")",
    String(STEP_NO.market) + ". 프록시.registerService(market = " + onchainServiceId("market") + ", payee <" + String(STEP_NO.escrow) + "의 에스크로>)",
    "끝나면 packages/shared/src/config/deployments/" + String(c.chainId) + "." + c.profile + ".json 에 주소, 블록, 정책 해시를 쓴다",
  );
  return lines;
}

function hex(v: bigint): string {
  return v.toString();
}

/** 보내기 직전에 한 줄로 정확한 내용을 보여 준다. */
function describeTx(label: string, to: Address | undefined, data: Hex, value: bigint | undefined, intent: string): string {
  const selector = data.slice(0, 10);
  return (
    "보냄: " + label + " | to " + (to ?? "(새 컨트랙트 생성)") + " | value " + hex(value ?? 0n) + " | 선택자 " + selector + " | 데이터 " + String((data.length - 2) / 2) + "바이트\n" +
    "  뜻: " + intent
  );
}

export async function preflight(ctx: DeployContext): Promise<void> {
  const { config, publicClient, sender, log } = ctx;
  const chainId = await publicClient.getChainId();
  if (chainId !== config.chainId) throw new Error("노드의 chainId(" + String(chainId) + ")가 설정 값(" + String(config.chainId) + ")과 다르다");
  const balance = await publicClient.getBalance({ address: sender.address });
  if (balance === 0n) throw new Error("운영자 " + sender.address + " 의 잔액이 0이다 (faucet으로 가스를 먼저)");
  log("확인: 운영자 잔액 " + hex(balance) + " (atto)");
  for (const id of REQUIRED_TEMPLATES) {
    const t = (await publicClient.readContract({ address: config.contracts.pclPrecompile, abi: iPclAbi, functionName: "policyTemplate", args: [id] })) as {
      templateId: string;
    };
    if (t.templateId !== id) throw new Error("정책 템플릿 " + id + " 이 체인에 등록돼 있지 않다 (policyAdmin이 먼저 등록해야 한다)");
  }
  log("확인: 정책 템플릿 " + REQUIRED_TEMPLATES.join(", ") + " 등록됨");
  if (!ctx.local) {
    const code = await publicClient.getCode({ address: config.contracts.identityRegistry });
    if (code === undefined || code === "0x") throw new Error("8004 IdentityRegistry에 코드가 없다");
    log("확인: 8004 IdentityRegistry 코드 있음");
  }
}

export async function executeDeploy(ctx: DeployContext): Promise<DeployResult> {
  const { config, publicClient, sender, log } = ctx;
  const operator = sender.address;
  const txHashes: Record<string, Hex> = {};
  const blocks: Record<string, number> = { ...(ctx.resume?.blocks ?? {}) };
  const contracts: NonNullable<Deployment["contracts"]> = { ...(ctx.resume?.contracts ?? {}) };
  const state: { policyHash?: Hex } = {};
  if (ctx.resume?.policyHash !== undefined) state.policyHash = ctx.resume.policyHash;
  const done = (step: DeployStep): void => {
    const partial: Deployment = { chainId: config.chainId, profile: config.profile, contracts: { ...contracts }, blocks: { ...blocks } };
    if (state.policyHash !== undefined) partial.policyHash = state.policyHash;
    ctx.onProgress?.(partial, step);
  };
  const send = async (label: string, intent: string, tx: { to?: Address; data: Hex; value?: bigint }) => {
    log(describeTx(label, tx.to, tx.data, tx.value, intent));
    const receipt = await sender.send({ label, ...tx });
    txHashes[label] = receipt.transactionHash;
    log("  -> 거래 " + receipt.transactionHash + " 블록 " + hex(receipt.blockNumber));
    return receipt;
  };
  const hasCode = async (address: Address): Promise<boolean> => {
    const code = await publicClient.getCode({ address });
    return code !== undefined && code !== "0x";
  };
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

  await preflight(ctx);
  if (ctx.resume !== undefined) log("== 이어서 한다: 파일에 적힌 주소를 체인에서 다시 읽어 확인하고, 끝난 단계는 건너뛴다 ==");

  // 1 구현: 파일에 주소가 있고 체인에 코드가 있으면 건너뛴다 (보내고 기록 전에 멈췄다면 남은 구현은 쓰이지 않는 고아라 해롭지 않다)
  const knownImpl = contracts.errandRouterImpl;
  let impl: Address;
  if (knownImpl !== undefined && (await hasCode(knownImpl))) {
    impl = knownImpl;
    log("건너뜀: 1 구현 " + impl + " (체인에 코드 있음)");
  } else {
    const implReceipt = await send(String(STEP_NO.impl) + " ErrandRouter 구현", "ErrandRouter 구현 컨트랙트를 만든다 (생성자 인자 없음)", { data: ctx.router.bytecode });
    const deployed = implReceipt.contractAddress;
    if (deployed === null || deployed === undefined) throw new Error("구현 배포 영수증에 주소가 없다");
    impl = getAddress(deployed);
    contracts.errandRouterImpl = impl;
    blocks.errandRouterImpl = Number(implReceipt.blockNumber);
  }
  done("impl");

  // 2 프록시 + 초기화 (같은 거래)
  let proxy: Address;
  const knownProxy = contracts.errandRouter;
  if (knownProxy !== undefined) {
    if (!(await hasCode(knownProxy))) throw new Error("파일의 프록시 " + knownProxy + " 에 체인 코드가 없다 (다른 체인이거나 기록이 틀렸다). 사람이 확인한 뒤");
    proxy = knownProxy;
    log("건너뜀: 2 프록시 " + proxy + " (체인에 코드 있음, 아래에서 소유자를 읽어 확인)");
  } else {
    const initializer = encodeFunctionData({ abi: errandRouterAbi, functionName: "initialize", args: [operator, config.contracts.identityRegistry] });
    const initData = encodeAbiParameters([{ type: "address" }, { type: "bytes" }], [impl, initializer]);
    const proxyReceipt = await send(String(STEP_NO.proxy) + " deployPclProxy", "UUPS 프록시를 만들고 initialize(owner " + operator + ", identityRegistry " + config.contracts.identityRegistry + ") 를 한 거래로 부른다 (구현 " + impl + ")", {
      to: config.contracts.pclPrecompile,
      data: encodeFunctionData({ abi: iPclAbi, functionName: "deployPclProxy", args: [2, 0n, initData] }),
    });
    let found: Address | undefined;
    for (const l of proxyReceipt.logs) {
      if (l.address.toLowerCase() !== config.contracts.pclPrecompile.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: iPclAbi, data: l.data, topics: l.topics });
        if (ev.eventName === "PclProxyDeployed") found = (ev.args as { proxy: Address }).proxy;
      } catch {
        /* 다른 이벤트 */
      }
    }
    if (found === undefined) throw new Error("PclProxyDeployed 이벤트에서 프록시 주소를 찾지 못했다");
    proxy = getAddress(found);
    contracts.errandRouter = proxy;
    blocks.errandRouter = Number(proxyReceipt.blockNumber);
  }
  done("proxy");
  const owner = (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "owner" })) as Address;
  const registry = (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "identityRegistry" })) as Address;
  if (!same(owner, operator)) throw new Error("프록시 소유자가 운영자가 아니다: " + owner);
  if (!same(registry, config.contracts.identityRegistry)) throw new Error("프록시의 identityRegistry가 설정 값과 다르다");
  log("확인: 프록시 " + proxy + " 소유자 = 운영자, identityRegistry = 설정 값");

  // 3 정책 바인딩 (전체 교체: 현재 값을 읽고 전체 배열을 다시 만든다). 이미 원하는 값이면 보내지 않는다.
  const readPolicies = async (): Promise<{ _contract: Address; admin: Address; policies: readonly PolicySet[] }> =>
    (await publicClient.readContract({ address: config.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [proxy] })) as {
      _contract: Address;
      admin: Address;
      policies: readonly PolicySet[];
    };
  const current = await readPolicies();
  if (current.admin !== zeroAddress && !same(current.admin, operator)) {
    throw new Error("정책 admin이 운영자가 아니다: " + current.admin + " (남이 먼저 잡았다. 이 프록시는 쓰지 않는다)");
  }
  const wanted = desiredConfig(config, proxy, operator, current.policies);
  if (same(current.admin, operator) && !hasChanges(diffPolicies(current.policies, wanted.policies))) {
    log("건너뜀: 3 정책이 이미 원하는 값이다 (admin = 운영자)");
  } else {
    const bindReceipt = await send(String(STEP_NO.policy) + " changeContractPolicies", "프록시 " + proxy + " 의 정책 admin을 " + operator + " 로 하고 정책 " + String(wanted.policies.length) + "개를 전체 교체로 건다 (pay 정책: " + describePayPolicy(config, payPolicySet(config)).join(" ; ") + ")", {
      to: config.contracts.pclPrecompile,
      data: encodeFunctionData({ abi: iPclAbi, functionName: "changeContractPolicies", args: [wanted] }),
    });
    blocks.policies = Number(bindReceipt.blockNumber);
  }

  // 4 다시 읽어 확인
  const after = await readPolicies();
  const diff = diffPolicies(after.policies, wanted.policies);
  if (hasChanges(diff)) throw new Error("정책을 다시 읽어 보니 원하는 값과 다르다: " + JSON.stringify(diff));
  if (!same(after.admin, operator)) throw new Error("정책 admin이 운영자가 아니다: " + after.admin);
  const hash = policyHash({ _contract: after._contract, admin: after.admin, policies: after.policies });
  state.policyHash = hash;
  log("확인: contractPolicies 일치, 정책 해시 " + hash);
  done("policy");

  // 5 목 서비스 등록
  const registered = async (id: string): Promise<readonly [Address, boolean]> =>
    (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "services", args: [onchainServiceId(id) as Hex] })) as readonly [Address, boolean];
  const numbers = STEP_NO;
  for (const s of ctx.services) {
    const existing = await registered(s.id);
    if (existing[0] !== zeroAddress) {
      if (!same(existing[0], s.payee)) throw new Error(s.id + " 는 이미 다른 payee로 등록돼 있다");
      log("건너뜀: " + s.id + " 이미 등록됨");
      continue;
    }
    await send(String(numbers.services) + " registerService " + s.id, "프록시 " + proxy + " 에 " + s.id + " (" + onchainServiceId(s.id) + ") 의 정산 주소를 " + s.payee + " 로 등록한다", {
      to: proxy,
      data: encodeFunctionData({ abi: errandRouterAbi, functionName: "registerService", args: [onchainServiceId(s.id) as Hex, s.payee] }),
    });
  }
  done("services");

  // 6 에스크로: 파일에 주소가 있고 체인에서 읽은 생성자 값이 지금 인자와 같으면 건너뛴다
  const readEscrow = async (address: Address, fn: string): Promise<Address> =>
    (await publicClient.readContract({ address, abi: marketEscrowAbi, functionName: fn as never })) as Address;
  let escrowAddr: Address | undefined;
  const knownEscrow = contracts.marketEscrow;
  if (knownEscrow !== undefined) {
    if (!(await hasCode(knownEscrow))) throw new Error("파일의 에스크로 " + knownEscrow + " 에 체인 코드가 없다. 사람이 확인한 뒤");
    const matches =
      same(await readEscrow(knownEscrow, "router"), proxy) &&
      same(await readEscrow(knownEscrow, "operator"), ctx.escrowOperator) &&
      same(await readEscrow(knownEscrow, "resolver"), ctx.resolver);
    if (!matches) throw new Error("파일의 에스크로 " + knownEscrow + " 의 router, operator, resolver가 이번 인자와 다르다. 이어서 할 수 없다 (사람이 확인한 뒤)");
    escrowAddr = knownEscrow;
    log("건너뜀: " + String(numbers.escrow) + " 에스크로 " + escrowAddr + " (체인에서 읽은 값이 인자와 같다)");
  } else {
    const escrowReceipt = await send(String(numbers.escrow) + " MarketEscrow", "MarketEscrow를 만든다 (owner " + operator + ", router " + proxy + ", operator " + ctx.escrowOperator + ", resolver " + ctx.resolver + ")", {
      data: encodeDeployData({ abi: marketEscrowAbi as never, bytecode: ctx.escrow.bytecode, args: [operator, proxy, ctx.escrowOperator, ctx.resolver] } as never),
    });
    const deployed = escrowReceipt.contractAddress;
    if (deployed === null || deployed === undefined) throw new Error("에스크로 영수증에 주소가 없다");
    escrowAddr = getAddress(deployed);
    contracts.marketEscrow = escrowAddr;
    blocks.marketEscrow = Number(escrowReceipt.blockNumber);
    if (!same(await readEscrow(escrowAddr, "router"), proxy)) throw new Error("에스크로의 router가 프록시가 아니다");
    if (!same(await readEscrow(escrowAddr, "operator"), ctx.escrowOperator)) throw new Error("에스크로 operator가 다르다");
    if (!same(await readEscrow(escrowAddr, "resolver"), ctx.resolver)) throw new Error("에스크로 resolver가 다르다");
  }
  done("escrow");

  // 7 시장 서비스 등록
  const market = await registered("market");
  if (market[0] !== zeroAddress) {
    if (!same(market[0], escrowAddr)) throw new Error("market 서비스가 이미 다른 주소로 등록돼 있다: " + market[0]);
    log("건너뜀: market 이미 등록됨");
  } else {
    await send(String(numbers.market) + " registerService market", "프록시 " + proxy + " 에 market (" + onchainServiceId("market") + ") 의 정산 주소를 에스크로 " + escrowAddr + " 로 등록한다", {
      to: proxy,
      data: encodeFunctionData({ abi: errandRouterAbi, functionName: "registerService", args: [onchainServiceId("market") as Hex, escrowAddr] }),
    });
  }

  // 최종 확인
  for (const s of [...ctx.services, { id: "market", payee: getAddress(escrowAddr) }]) {
    const got = await registered(s.id);
    if (!same(got[0], s.payee) || !got[1]) throw new Error("서비스 " + s.id + " 등록을 다시 읽어 보니 다르다");
  }
  log("확인: 서비스 " + String(ctx.services.length + 1) + "개 등록 일치");
  done("market");

  const deployment: Deployment = { chainId: config.chainId, profile: config.profile, contracts, blocks, policyHash: hash };
  return { deployment, txHashes };
}
