import { decodeEventLog, encodeAbiParameters, encodeDeployData, encodeFunctionData, getAddress, zeroAddress } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { errandRouterAbi, marketEscrowAbi, onchainServiceId } from "@yongi/shared";
import type { ChainConfig, Deployment } from "@yongi/shared";
import type { Artifact } from "./artifacts";
import type { Sender } from "./clients";
import { iPclAbi } from "./pcl-abi";
import { REQUIRED_TEMPLATES, desiredConfig, diffPolicies, hasChanges, policyHash } from "./policy";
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
  /** 단계마다 지금까지의 결과(부분 배포 기록). 사람이 중간에 멈춰도 주소를 잃지 않게. */
  onProgress?: (partial: Deployment) => void;
};

export type DeployResult = { deployment: Deployment; txHashes: Record<string, Hex> };

/** 보내기 전에 보여 주는 계획 (앞 단계 결과가 필요한 값은 자리 이름으로 쓴다). */
export function planLines(ctx: Pick<DeployContext, "config" | "services" | "escrowOperator" | "resolver">, operator: Address): string[] {
  const c = ctx.config;
  const lines = [
    "체인: " + c.name + " (chainId " + String(c.chainId) + ", 프로필 " + c.profile + ")",
    "운영자(소유자, 정책 admin): " + operator,
    "1. ErrandRouter 구현 배포 (생성 코드, 생성자 인자 없음)",
    "2. IPcl.deployPclProxy(UUPS, 0, abi.encode(<1의 구현 주소>, initialize(" + operator + ", " + c.contracts.identityRegistry + "))) -> to " + c.contracts.pclPrecompile,
    "3. IPcl.changeContractPolicies({_contract: <2의 프록시>, admin: " + operator + ", policies: 현재 값 + pay 정책}) -> to " + c.contracts.pclPrecompile,
    "4. contractPolicies(<프록시>) 읽어 확인, 정책 해시 기록 (거래 없음)",
  ];
  let n = 5;
  for (const s of ctx.services) {
    lines.push(String(n) + ". 프록시.registerService(" + s.id + " = " + onchainServiceId(s.id) + ", payee " + s.payee + ")");
    n += 1;
  }
  lines.push(
    String(n) + ". MarketEscrow 배포(owner " + operator + ", router <프록시>, operator " + ctx.escrowOperator + ", resolver " + ctx.resolver + ")",
    String(n + 1) + ". 프록시.registerService(market = " + onchainServiceId("market") + ", payee <6의 에스크로>)",
    "끝나면 packages/shared/src/config/deployments/" + String(c.chainId) + "." + c.profile + ".json 에 주소, 블록, 정책 해시를 쓴다",
  );
  return lines;
}

function hex(v: bigint): string {
  return v.toString();
}

/** 보내기 직전에 한 줄로 정확한 내용을 보여 준다. */
function describeTx(label: string, to: Address | undefined, data: Hex, value: bigint | undefined): string {
  const selector = data.slice(0, 10);
  return "보냄: " + label + " | to " + (to ?? "(새 컨트랙트 생성)") + " | value " + hex(value ?? 0n) + " | 선택자 " + selector + " | 데이터 " + String((data.length - 2) / 2) + "바이트";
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
  const blocks: Record<string, number> = {};
  const contracts: NonNullable<Deployment["contracts"]> = {};
  const state: { policyHash?: Hex } = {};
  const progress = (): void => {
    const partial: Deployment = { chainId: config.chainId, profile: config.profile, contracts: { ...contracts }, blocks: { ...blocks } };
    if (state.policyHash !== undefined) partial.policyHash = state.policyHash;
    ctx.onProgress?.(partial);
  };
  const send = async (label: string, tx: { to?: Address; data: Hex; value?: bigint }) => {
    log(describeTx(label, tx.to, tx.data, tx.value));
    const receipt = await sender.send({ label, ...tx });
    txHashes[label] = receipt.transactionHash;
    log("  -> 거래 " + receipt.transactionHash + " 블록 " + hex(receipt.blockNumber));
    return receipt;
  };

  await preflight(ctx);

  // 1 구현
  const implReceipt = await send("1 ErrandRouter 구현", { data: ctx.router.bytecode });
  const impl = implReceipt.contractAddress;
  if (impl === null || impl === undefined) throw new Error("구현 배포 영수증에 주소가 없다");
  contracts.errandRouterImpl = getAddress(impl);
  blocks.errandRouterImpl = Number(implReceipt.blockNumber);
  progress();

  // 2 프록시 + 초기화 (같은 거래)
  const initializer = encodeFunctionData({ abi: errandRouterAbi, functionName: "initialize", args: [operator, config.contracts.identityRegistry] });
  const initData = encodeAbiParameters([{ type: "address" }, { type: "bytes" }], [impl, initializer]);
  const proxyReceipt = await send("2 deployPclProxy", {
    to: config.contracts.pclPrecompile,
    data: encodeFunctionData({ abi: iPclAbi, functionName: "deployPclProxy", args: [2, 0n, initData] }),
  });
  let proxy: Address | undefined;
  for (const l of proxyReceipt.logs) {
    if (l.address.toLowerCase() !== config.contracts.pclPrecompile.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: iPclAbi, data: l.data, topics: l.topics });
      if (ev.eventName === "PclProxyDeployed") proxy = (ev.args as { proxy: Address }).proxy;
    } catch {
      /* 다른 이벤트 */
    }
  }
  if (proxy === undefined) throw new Error("PclProxyDeployed 이벤트에서 프록시 주소를 찾지 못했다");
  contracts.errandRouter = getAddress(proxy);
  blocks.errandRouter = Number(proxyReceipt.blockNumber);
  progress();
  const owner = (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "owner" })) as Address;
  const registry = (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "identityRegistry" })) as Address;
  if (owner.toLowerCase() !== operator.toLowerCase()) throw new Error("프록시 소유자가 운영자가 아니다: " + owner);
  if (registry.toLowerCase() !== config.contracts.identityRegistry.toLowerCase()) throw new Error("프록시의 identityRegistry가 설정 값과 다르다");
  log("확인: 프록시 " + proxy + " 소유자 = 운영자, identityRegistry = 설정 값");

  // 3 정책 바인딩 (전체 교체: 현재 값을 읽고 전체 배열을 다시 만든다)
  const current = (await publicClient.readContract({ address: config.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [proxy] })) as {
    policies: readonly PolicySet[];
  };
  const wanted = desiredConfig(config, proxy, operator, current.policies);
  const bindReceipt = await send("3 changeContractPolicies", {
    to: config.contracts.pclPrecompile,
    data: encodeFunctionData({ abi: iPclAbi, functionName: "changeContractPolicies", args: [wanted] }),
  });
  blocks.policies = Number(bindReceipt.blockNumber);

  // 4 다시 읽어 확인
  const after = (await publicClient.readContract({ address: config.contracts.pclPrecompile, abi: iPclAbi, functionName: "contractPolicies", args: [proxy] })) as {
    _contract: Address;
    admin: Address;
    policies: readonly PolicySet[];
  };
  const diff = diffPolicies(after.policies, wanted.policies);
  if (hasChanges(diff)) throw new Error("정책을 다시 읽어 보니 원하는 값과 다르다: " + JSON.stringify(diff));
  if (after.admin.toLowerCase() !== operator.toLowerCase()) throw new Error("정책 admin이 운영자가 아니다: " + after.admin);
  const hash = policyHash({ _contract: after._contract, admin: after.admin, policies: after.policies });
  state.policyHash = hash;
  log("확인: contractPolicies 일치, 정책 해시 " + hash);
  progress();

  // 5 목 서비스 등록
  for (const s of ctx.services) {
    const sid = onchainServiceId(s.id) as Hex;
    const existing = (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "services", args: [sid] })) as readonly [Address, boolean];
    if (existing[0] !== zeroAddress) {
      if (existing[0].toLowerCase() !== s.payee.toLowerCase()) throw new Error(s.id + " 는 이미 다른 payee로 등록돼 있다");
      log("건너뜀: " + s.id + " 이미 등록됨");
      continue;
    }
    await send("5 registerService " + s.id, {
      to: proxy,
      data: encodeFunctionData({ abi: errandRouterAbi, functionName: "registerService", args: [sid, s.payee] }),
    });
  }

  // 6 에스크로
  const escrowReceipt = await send("6 MarketEscrow", {
    data: encodeDeployData({ abi: marketEscrowAbi as never, bytecode: ctx.escrow.bytecode, args: [operator, proxy, ctx.escrowOperator, ctx.resolver] } as never),
  });
  const escrowAddr = escrowReceipt.contractAddress;
  if (escrowAddr === null || escrowAddr === undefined) throw new Error("에스크로 영수증에 주소가 없다");
  contracts.marketEscrow = getAddress(escrowAddr);
  blocks.marketEscrow = Number(escrowReceipt.blockNumber);
  progress();
  const read = async (fn: string): Promise<Address> => (await publicClient.readContract({ address: escrowAddr, abi: marketEscrowAbi, functionName: fn as never })) as Address;
  if ((await read("router")).toLowerCase() !== proxy.toLowerCase()) throw new Error("에스크로의 router가 프록시가 아니다");
  if ((await read("operator")).toLowerCase() !== ctx.escrowOperator.toLowerCase()) throw new Error("에스크로 operator가 다르다");
  if ((await read("resolver")).toLowerCase() !== ctx.resolver.toLowerCase()) throw new Error("에스크로 resolver가 다르다");
  await send("7 registerService market", {
    to: proxy,
    data: encodeFunctionData({ abi: errandRouterAbi, functionName: "registerService", args: [onchainServiceId("market") as Hex, escrowAddr] }),
  });

  // 최종 확인
  for (const s of [...ctx.services, { id: "market", payee: getAddress(escrowAddr) }]) {
    const got = (await publicClient.readContract({ address: proxy, abi: errandRouterAbi, functionName: "services", args: [onchainServiceId(s.id) as Hex] })) as readonly [Address, boolean];
    if (got[0].toLowerCase() !== s.payee.toLowerCase() || !got[1]) throw new Error("서비스 " + s.id + " 등록을 다시 읽어 보니 다르다");
  }
  log("확인: 서비스 " + String(ctx.services.length + 1) + "개 등록 일치");

  const deployment: Deployment = { chainId: config.chainId, profile: config.profile, contracts, blocks, policyHash: hash };
  return { deployment, txHashes };
}
