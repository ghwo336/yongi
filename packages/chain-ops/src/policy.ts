import { decodeAbiParameters, encodeAbiParameters, getAbiItem, keccak256, toFunctionSelector } from "viem";
import type { AbiParameter, Address, Hex } from "viem";
import { errandRouterAbi, wonToAokrw } from "@yongi/shared";
import type { ChainConfig } from "@yongi/shared";
import { iPclAbi } from "./pcl-abi";

/** `_policies(...)`의 입력 순서 (PCL_PRECOMPILE_DETAILS.md "Policy Encoding Reference"). */
const POLICY_INPUT_INDEX = {
  PERIODIC_VOLUME_POLICY: 2,
  AGENT_OKRW_TRANSFER_LIMIT_POLICY: 3,
  LOGICAL_POLICY: 4,
} as const;
export type KnownTemplate = keyof typeof POLICY_INPUT_INDEX;
export const REQUIRED_TEMPLATES: readonly KnownTemplate[] = ["AGENT_OKRW_TRANSFER_LIMIT_POLICY", "PERIODIC_VOLUME_POLICY", "LOGICAL_POLICY"];

export type PolicySet = { templateId: string; policy: Hex; selector: Hex };
export type ContractPolicyConfig = { _contract: Address; admin: Address; policies: readonly PolicySet[] };

/** 사용자별 전체 안전 상한 (pcl-policies.md 표: 30일 1,000,000원, 값은 Claude 제안). */
export const PAY_PERIODIC_LIMIT_WON = 1_000_000n;
export const PAY_PERIODIC_RESET_SECONDS = 30n * 24n * 60n * 60n;
const LOGICAL_AND = 1;

function policyInput(index: number): AbiParameter {
  const fn = getAbiItem({ abi: iPclAbi, name: "_policies" });
  if (fn === undefined || fn.type !== "function") throw new Error("IPcl ABI에 _policies가 없다");
  const input = fn.inputs[index];
  if (input === undefined) throw new Error("IPcl _policies 입력 " + String(index) + " 가 없다");
  return input;
}

function encodePolicy(template: KnownTemplate, value: unknown): Hex {
  return encodeAbiParameters([policyInput(POLICY_INPUT_INDEX[template])], [value]);
}

/** ErrandRouter.pay의 4바이트 선택자 (생성된 ABI에서 뽑는다). */
export function paySelector(): Hex {
  const item = getAbiItem({ abi: errandRouterAbi, name: "pay" });
  if (item === undefined || item.type !== "function") throw new Error("ErrandRouter ABI에 pay가 없다");
  return toFunctionSelector(item);
}

/** `pay`에 거는 정책: And(한 번에 쓸 돈 = 에이전트 TransferLimit, 30일 전체 상한). 자식 선택자는 비운다. */
export function payPolicySet(config: ChainConfig): PolicySet {
  const children: PolicySet[] = [
    {
      templateId: "AGENT_OKRW_TRANSFER_LIMIT_POLICY",
      policy: encodePolicy("AGENT_OKRW_TRANSFER_LIMIT_POLICY", { reserved: 0n }),
      selector: "0x",
    },
    {
      templateId: "PERIODIC_VOLUME_POLICY",
      policy: encodePolicy("PERIODIC_VOLUME_POLICY", {
        tokens: [config.nativeDenom],
        limits: [{ maxAmount: wonToAokrw(PAY_PERIODIC_LIMIT_WON), resetPeriodSeconds: PAY_PERIODIC_RESET_SECONDS }],
      }),
      selector: "0x",
    },
  ];
  return {
    templateId: "LOGICAL_POLICY",
    policy: encodePolicy("LOGICAL_POLICY", { quantifier: LOGICAL_AND, children }),
    selector: paySelector(),
  };
}

/**
 * 전체 교체 규칙 (pcl-policies.md): 현재 값을 읽고 전체 배열을 다시 만든다. 같은 선택자의 항목만 우리 것으로 바꾸고 나머지는 둔다.
 * 빈 선택자 정책은 만들지 않는다 (모든 호출에 걸린다).
 */
export function isEmptySelector(p: PolicySet): boolean {
  return p.selector === "0x";
}

export function mergePolicies(current: readonly PolicySet[], ours: PolicySet): PolicySet[] {
  if (isEmptySelector(ours)) throw new Error("빈 셀렉터 정책은 만들지 않는다 (운영자 함수까지 걸린다)");
  if (current.some(isEmptySelector)) throw new Error("이미 걸린 정책에 빈 셀렉터 정책이 있다 (모든 호출에 걸린다). 유지한 채 전체 교체하지 않는다");
  const kept = current.filter((p) => p.selector.toLowerCase() !== ours.selector.toLowerCase());
  return [...kept, ours];
}

export function desiredConfig(config: ChainConfig, proxy: Address, admin: Address, current: readonly PolicySet[]): ContractPolicyConfig {
  return { _contract: proxy, admin, policies: mergePolicies(current, payPolicySet(config)) };
}

function contractPoliciesOutput(): AbiParameter {
  const fn = getAbiItem({ abi: iPclAbi, name: "contractPolicies" });
  if (fn === undefined || fn.type !== "function") throw new Error("IPcl ABI에 contractPolicies가 없다");
  const out = fn.outputs[0];
  if (out === undefined) throw new Error("contractPolicies 출력이 없다");
  return out;
}

/** 정책 해시: 읽어 온 ContractPolicyConfig를 ABI 인코딩해 keccak256. 배포 결과 파일에 남긴다. */
export function policyHash(config: ContractPolicyConfig): Hex {
  return keccak256(encodeAbiParameters([contractPoliciesOutput()], [config]));
}

export type PolicyDiffEntry =
  | { kind: "added"; selector: Hex; templateId: string; after: string }
  | { kind: "removed"; selector: Hex; templateId: string; before: string }
  | { kind: "changed"; selector: Hex; templateId: string; before: string; after: string }
  | { kind: "same"; selector: Hex; templateId: string };

function fingerprint(p: PolicySet): string {
  return p.templateId + ":" + keccak256(p.policy);
}

/** 선택자 기준으로 현재와 원하는 값을 비교한다 (순서는 비교하지 않는다: 체인이 순서를 보장하지 않는다). */
export function diffPolicies(current: readonly PolicySet[], desired: readonly PolicySet[]): PolicyDiffEntry[] {
  const key = (s: Hex): string => s.toLowerCase();
  const cur = new Map(current.map((p) => [key(p.selector), p]));
  const want = new Map(desired.map((p) => [key(p.selector), p]));
  const out: PolicyDiffEntry[] = [];
  for (const [k, d] of want) {
    const c = cur.get(k);
    if (c === undefined) out.push({ kind: "added", selector: d.selector, templateId: d.templateId, after: fingerprint(d) });
    else if (fingerprint(c) === fingerprint(d)) out.push({ kind: "same", selector: d.selector, templateId: d.templateId });
    else out.push({ kind: "changed", selector: d.selector, templateId: d.templateId, before: fingerprint(c), after: fingerprint(d) });
  }
  for (const [k, c] of cur) {
    if (!want.has(k)) out.push({ kind: "removed", selector: c.selector, templateId: c.templateId, before: fingerprint(c) });
  }
  return out;
}

export function hasChanges(diff: readonly PolicyDiffEntry[]): boolean {
  return diff.some((d) => d.kind !== "same");
}

export function formatDiff(diff: readonly PolicyDiffEntry[]): string[] {
  if (diff.length === 0) return ["(정책 없음)"];
  return diff.map((d) => {
    const head = d.selector === "0x" ? "(빈 셀렉터)" : d.selector;
    switch (d.kind) {
      case "added":
        return "+ " + head + " " + d.templateId + " 새로 건다 [" + d.after + "]";
      case "removed":
        return "- " + head + " " + d.templateId + " 지워진다 [" + d.before + "]";
      case "changed":
        return "~ " + head + " " + d.templateId + " 바뀐다 [" + d.before + "] -> [" + d.after + "]";
      case "same":
        return "= " + head + " " + d.templateId + " 같다";
    }
  });
}

/** 사람이 읽을 요약: 로직 정책 자식의 한도 값을 풀어서 보여 준다. */
export function describePayPolicy(config: ChainConfig, ps: PolicySet): string[] {
  const lines = [ps.templateId + " selector=" + ps.selector];
  if (ps.templateId !== "LOGICAL_POLICY") return lines;
  const [logical] = decodeAbiParameters([policyInput(POLICY_INPUT_INDEX.LOGICAL_POLICY)], ps.policy) as [
    { quantifier: number; children: readonly PolicySet[] },
  ];
  lines.push("  quantifier=" + (logical.quantifier === LOGICAL_AND ? "And" : String(logical.quantifier)));
  for (const child of logical.children) {
    lines.push("  - " + child.templateId + " [" + keccak256(child.policy) + "]");
    if (child.templateId === "PERIODIC_VOLUME_POLICY") {
      const [v] = decodeAbiParameters([policyInput(POLICY_INPUT_INDEX.PERIODIC_VOLUME_POLICY)], child.policy) as [
        { tokens: readonly string[]; limits: readonly { maxAmount: bigint; resetPeriodSeconds: bigint }[] },
      ];
      lines.push("    tokens=" + v.tokens.join(",") + " (체인 denom " + config.nativeDenom + ")");
      for (const l of v.limits) lines.push("    maxAmount=" + l.maxAmount.toString() + " aokrw, reset=" + l.resetPeriodSeconds.toString() + "s");
    }
  }
  return lines;
}
