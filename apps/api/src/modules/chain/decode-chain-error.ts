import type { AppErrorCode, FactLine } from "@yongi/shared";
import { codeForChainError, formatKstDateTime, formatWon } from "@yongi/shared";
import type { Abi, Hex } from "viem";
import { BaseError, decodeErrorResult, isHex } from "viem";
import { ERRAND_ROUTER_ABI, MARKET_ESCROW_ERRORS_ABI, PCL_ERRORS_ABI } from "./abi";

export type DecodedChainError = {
  source: "router" | "escrow" | "pcl" | "unknown";
  /** 컨트랙트 오류 이름. 못 풀면 null. */
  name: string | null;
  args: readonly unknown[];
  code: AppErrorCode;
  /** 화면에 찍을 사실 줄. 숫자(한도, resetAt)는 오류 인자에서 온다 (LLM이 만들지 않는다). */
  facts: FactLine[];
  /** 서비스 id가 인자에 있으면 그 값 (bytes32). */
  serviceId?: Hex;
};

const SOURCES: ReadonlyArray<{ source: "router" | "escrow" | "pcl"; abi: Abi }> = [
  { source: "router", abi: ERRAND_ROUTER_ABI },
  { source: "escrow", abi: MARKET_ESCROW_ERRORS_ABI },
  { source: "pcl", abi: PCL_ERRORS_ABI },
];

const UNKNOWN: DecodedChainError = { source: "unknown", name: null, args: [], code: "INTERNAL", facts: [] };

function hasData(value: unknown): value is { data: unknown } {
  return typeof value === "object" && value !== null && "data" in value;
}

/** viem 오류, JSON-RPC 오류 모양, 또는 16진수 문자열에서 되돌림 바이트를 꺼낸다. */
export function extractRevertData(input: unknown): Hex | undefined {
  if (typeof input === "string") return isHex(input) ? input : undefined;
  const candidates: unknown[] = [];
  if (input instanceof BaseError) {
    // 가장 안쪽 원인부터 data를 찾는다.
    input.walk((e) => {
      candidates.push(e);
      return false;
    });
  } else {
    candidates.push(input);
  }
  for (const c of candidates.reverse()) {
    let cur: unknown = c;
    for (let depth = 0; depth < 4 && hasData(cur); depth += 1) {
      if (typeof cur.data === "string" && isHex(cur.data)) return cur.data;
      cur = cur.data;
    }
  }
  return undefined;
}

function factsFor(name: string, args: readonly unknown[]): FactLine[] {
  const big = (i: number): bigint | undefined => (typeof args[i] === "bigint" ? (args[i] as bigint) : undefined);
  const dangerLine = (label: string, value: string): FactLine => ({ label, value, tone: "danger" });
  switch (name) {
    case "ExceededAgentTransferLimit":
    case "ExceededServicePerTx": {
      const cap = big(0);
      const value = big(1);
      if (cap === undefined || value === undefined) return [];
      return [{ label: "한 번에 쓸 수 있는 돈", value: formatWon(cap) }, dangerLine("이번 금액", formatWon(value))];
    }
    case "ExceededServicePeriodLimit": {
      const limit = big(0);
      const wouldBe = big(1);
      const resetAt = big(2);
      if (limit === undefined || wouldBe === undefined) return [];
      const lines: FactLine[] = [
        { label: "쓸 수 있는 돈", value: formatWon(limit) },
        dangerLine("이번 결제 뒤 합계", formatWon(wouldBe)),
      ];
      if (resetAt !== undefined && resetAt > 0n) lines.push({ label: "다시 채워지는 때", value: formatKstDateTime(Number(resetAt) * 1000) });
      return lines;
    }
    case "ServiceExpired": {
      const at = big(1);
      return at !== undefined && at > 0n ? [{ label: "끝난 때", value: formatKstDateTime(Number(at) * 1000) }] : [];
    }
    default:
      return [];
  }
}

/**
 * 되돌림 바이트(또는 그것을 품은 오류)를 컨트랙트 오류 이름과 AppErrorCode로 푼다 (errors.md "ErrandRouter 오류 → AppErrorCode").
 * 모르는 바이트는 INTERNAL (원인을 모를 때 그럴듯한 이유를 붙이지 않는다).
 */
export function decodeChainError(input: unknown): DecodedChainError {
  const data = extractRevertData(input);
  if (data === undefined || data.length < 10) return UNKNOWN;
  for (const { source, abi } of SOURCES) {
    try {
      const decoded = decodeErrorResult({ abi, data });
      const args = decoded.args ?? [];
      // viem이 기본으로 푸는 표준 Error(string), Panic(uint256)은 우리 컨트랙트 오류가 아니다
      if (decoded.errorName === "Error" || decoded.errorName === "Panic") return { ...UNKNOWN, name: decoded.errorName, args };
      const first = args[0];
      const result: DecodedChainError = {
        source,
        name: decoded.errorName,
        args,
        code: codeForChainError(source, decoded.errorName),
        facts: factsFor(decoded.errorName, args),
      };
      if (typeof first === "string" && isHex(first) && first.length === 66 && /^Service/.test(decoded.errorName)) result.serviceId = first;
      return result;
    } catch {
      // 이 ABI에 없는 오류. 다음 ABI로.
    }
  }
  return UNKNOWN;
}
