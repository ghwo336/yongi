import { z } from "zod";

/** 0x + 40자리 16진수 (체인 주소). 체크섬은 보지 않는다. */
export type Address = `0x${string}`;
/** 0x + 64자리 16진수 (해시, errandRef, quoteHash 등 32바이트). */
export type Hex32 = `0x${string}`;

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HEX32_PATTERN = /^0x[0-9a-fA-F]{64}$/;

export const AddressSchema = z
  .string()
  .regex(ADDRESS_PATTERN, "0x 뒤에 40자리 16진수여야 한다")
  .transform((v) => v as Address);
export const Hex32Schema = z
  .string()
  .regex(HEX32_PATTERN, "0x 뒤에 64자리 16진수여야 한다")
  .transform((v) => v as Hex32);

export function isAddress(value: unknown): value is Address {
  return typeof value === "string" && ADDRESS_PATTERN.test(value);
}

export function isHex32(value: unknown): value is Hex32 {
  return typeof value === "string" && HEX32_PATTERN.test(value);
}

/** 0x + 짝수 자리 16진수 (calldata). 빈 데이터는 "0x". */
export const HexDataSchema = z.string().regex(/^0x([0-9a-fA-F]{2})*$/, "0x 뒤에 짝수 자리 16진수여야 한다");
