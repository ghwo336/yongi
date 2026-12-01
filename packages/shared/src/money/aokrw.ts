import { z } from "zod";
import { AppError } from "../errors/app-error";

/** 1 OKRW = 1원 = 10^18 aokrw (docs/wiki/maroo/facts.md). 금액은 언제나 bigint, JSON에서는 10진 정수 문자열. */
export const AOKRW_PER_WON = 10n ** 18n;

/** 2^256 - 1. 체인의 uint256에 담기는 최댓값. */
export const UINT256_MAX = 2n ** 256n - 1n;

const UINT256_MAX_DIGITS = UINT256_MAX.toString(10).length;
const DECIMAL_INTEGER = /^(0|[1-9][0-9]*)$/;

/** 금액 파싱 실패. 입력이 잘못된 것이라 VALIDATION (errors.md). */
export class MoneyParseError extends AppError {
  constructor(message: string) {
    super("VALIDATION", message);
    this.name = "MoneyParseError";
  }
}

/** 10진 정수 문자열이고 uint256에 담기는가 (선행 0, 부호, 소수점, 공백, 지수 표기 없음). */
export function isAokrwString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    DECIMAL_INTEGER.test(value) &&
    value.length <= UINT256_MAX_DIGITS &&
    BigInt(value) <= UINT256_MAX
  );
}

/** 10진 정수 문자열을 aokrw bigint로. 숫자 타입, 소수, 음수, 선행 0은 던진다. */
export function parseAokrw(value: string): bigint {
  if (!isAokrwString(value)) {
    throw new MoneyParseError("금액은 0 이상 uint256 최댓값 이하의 10진 정수 문자열이어야 한다");
  }
  return BigInt(value);
}

/** aokrw bigint를 JSON에 싣는 10진 정수 문자열로. 음수는 던진다. */
export function aokrwToString(amountAokrw: bigint): string {
  if (typeof amountAokrw !== "bigint" || amountAokrw < 0n || amountAokrw > UINT256_MAX) {
    throw new MoneyParseError("금액은 0 이상 uint256 최댓값 이하의 bigint여야 한다");
  }
  return amountAokrw.toString(10);
}

/** 원(정수) → aokrw. */
export function wonToAokrw(won: bigint): bigint {
  return won * AOKRW_PER_WON;
}

/** aokrw → 원. 원 아래는 버린다. */
export function aokrwToWon(amountAokrw: bigint): bigint {
  return amountAokrw / AOKRW_PER_WON;
}

/** API 스키마용: 10진 정수 문자열. 타입은 string 그대로 두고 필요할 때 parseAokrw로 푼다. */
export const AokrwStringSchema = z
  .string()
  .regex(DECIMAL_INTEGER, "금액은 0 이상의 10진 정수 문자열이어야 한다")
  .refine(isAokrwString, "금액은 uint256 최댓값 이하여야 한다");
