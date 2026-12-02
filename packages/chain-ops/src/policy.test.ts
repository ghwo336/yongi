import { decodeAbiParameters, getAbiItem, toFunctionSelector } from "viem";
import { describe, expect, it } from "vitest";
import { TESTNET, errandRouterAbi, wonToAokrw } from "@yongi/shared";
import { iPclAbi } from "./pcl-abi";
import {
  PAY_PERIODIC_LIMIT_WON,
  PAY_PERIODIC_RESET_SECONDS,
  desiredConfig,
  describePayPolicy,
  diffPolicies,
  formatDiff,
  hasChanges,
  mergePolicies,
  payPolicySet,
  paySelector,
  policyHash,
} from "./policy";
import type { PolicySet } from "./policy";

const fake = (byte: string): `0x${string}` => ("0x" + byte.repeat(20)) as `0x${string}`; // 시험용 가짜 주소
const PROXY = fake("11");
const ADMIN = fake("22");

describe("pay 정책", () => {
  it("선택자는 pay(bytes32,bytes32,bytes32)다", () => {
    const sig = getAbiItem({ abi: errandRouterAbi, name: "pay" });
    expect(sig?.type).toBe("function");
    expect(paySelector()).toBe(toFunctionSelector("pay(bytes32,bytes32,bytes32)"));
  });

  it("최상위는 LOGICAL_POLICY And, 선택자는 pay, 자식 선택자는 비어 있다", () => {
    const ps = payPolicySet(TESTNET);
    expect(ps.templateId).toBe("LOGICAL_POLICY");
    expect(ps.selector).toBe(paySelector());
    const fn = getAbiItem({ abi: iPclAbi, name: "_policies" });
    if (fn === undefined || fn.type !== "function") throw new Error("no _policies");
    const input = fn.inputs[4];
    if (input === undefined) throw new Error("no input");
    const [logical] = decodeAbiParameters([input], ps.policy) as [{ quantifier: number; children: PolicySet[] }];
    expect(logical.quantifier).toBe(1);
    expect(logical.children.map((c) => c.templateId)).toEqual(["AGENT_OKRW_TRANSFER_LIMIT_POLICY", "PERIODIC_VOLUME_POLICY"]);
    expect(logical.children.every((c) => c.selector === "0x")).toBe(true);
  });

  it("전체 상한은 30일 1,000,000원이고 denom은 config 값이다", () => {
    const text = describePayPolicy(TESTNET, payPolicySet(TESTNET)).join("\n");
    expect(text).toContain("tokens=" + TESTNET.nativeDenom);
    expect(text).toContain("maxAmount=" + wonToAokrw(PAY_PERIODIC_LIMIT_WON).toString());
    expect(text).toContain("reset=" + PAY_PERIODIC_RESET_SECONDS.toString() + "s");
  });

  it("같은 입력이면 같은 바이트(결정적)이고 해시도 같다", () => {
    const a = desiredConfig(TESTNET, PROXY, ADMIN, []);
    const b = desiredConfig(TESTNET, PROXY, ADMIN, []);
    expect(policyHash(a)).toBe(policyHash(b));
    expect(policyHash(a)).toMatch(/^0x[0-9a-f]{64}$/);
    const other = desiredConfig(TESTNET, PROXY, fake("33"), []);
    expect(policyHash(other)).not.toBe(policyHash(a));
  });
});

describe("전체 교체 규칙", () => {
  const ours = payPolicySet(TESTNET);
  const foreign: PolicySet = { templateId: "VOLUME_POLICY", policy: "0x1234", selector: "0xdeadbeef" };

  it("다른 선택자의 현재 항목은 그대로 두고 pay만 바꾼다", () => {
    const stale: PolicySet = { templateId: "LOGICAL_POLICY", policy: "0x00", selector: paySelector() };
    const merged = mergePolicies([foreign, stale], ours);
    expect(merged).toHaveLength(2);
    expect(merged).toContainEqual(foreign);
    expect(merged).toContainEqual(ours);
  });

  it("빈 셀렉터 정책은 거절한다", () => {
    expect(() => mergePolicies([], { ...ours, selector: "0x" })).toThrow(/빈 셀렉터/);
  });

  it("이미 걸린 정책에 빈 셀렉터가 있으면 유지한 채 합치지 않는다", () => {
    const empty: PolicySet = { templateId: "VOLUME_POLICY", policy: "0x1234", selector: "0x" };
    expect(() => mergePolicies([empty], ours)).toThrow(/빈 셀렉터 정책이 있다/);
    expect(() => desiredConfig(TESTNET, PROXY, ADMIN, [empty])).toThrow(/빈 셀렉터/);
  });
});

describe("차이", () => {
  const ours = payPolicySet(TESTNET);

  it("없던 정책은 added, 같으면 same, 값이 다르면 changed, 빠진 것은 removed", () => {
    expect(diffPolicies([], [ours])[0]?.kind).toBe("added");
    expect(diffPolicies([ours], [ours])[0]?.kind).toBe("same");
    expect(hasChanges(diffPolicies([ours], [ours]))).toBe(false);
    const tweaked: PolicySet = { ...ours, policy: "0x01" };
    expect(diffPolicies([tweaked], [ours])[0]?.kind).toBe("changed");
    const gone: PolicySet = { templateId: "VOLUME_POLICY", policy: "0x1234", selector: "0xdeadbeef" };
    const d = diffPolicies([ours, gone], [ours]);
    expect(d.map((x) => x.kind).sort()).toEqual(["removed", "same"]);
    expect(hasChanges(d)).toBe(true);
  });

  it("출력 글에는 선택자와 템플릿과 정책 지문이 들어간다", () => {
    const lines = formatDiff(diffPolicies([], [ours]));
    expect(lines[0]).toContain(paySelector());
    expect(lines[0]).toContain("LOGICAL_POLICY");
    expect(formatDiff([])).toEqual(["(정책 없음)"]);
  });
});
