// quoteHash = keccak256(정규화한 JSON {serviceId, offerRef, lines, amountAokrw, expiresAtMs}) (Y-16 2번, interface.md).
// 정규화: 키를 글자 순으로 정렬, bigint는 10진 정수 문자열, 공백 없음. 같은 내용이면 언제나 같은 해시.
import { onchainServiceId } from "@yongi/shared";
import type { Hex32, ServiceId } from "@yongi/shared";
import { ConnectorError } from "./errors";
import type { Quote, QuoteLine } from "./types";

/**
 * 정규화 규칙: 글은 NFC로 맞추고, 객체 키는 UTF-16 코드 단위 순으로 정렬하고(기본 비교), bigint는 10진 문자열,
 * 숫자는 안전한 정수만, 공백 없음. 일반 객체, 배열, 원시값만 받는다 (Date, Map, 클래스 인스턴스는 거절).
 */
export function normalizeJson(value: unknown): string {
  if (typeof value === "bigint") return JSON.stringify(value.toString(10));
  if (typeof value === "string") return JSON.stringify(value.normalize("NFC"));
  if (typeof value === "boolean" || value === null) return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new RangeError("정규화 JSON의 숫자는 안전한 정수여야 한다 (금액은 bigint)");
    return String(value);
  }
  if (Array.isArray(value)) return "[" + value.map((v) => normalizeJson(v)).join(",") + "]";
  if (typeof value === "object") {
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new TypeError("정규화 JSON은 일반 객체만 받는다");
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k.normalize("NFC"), v] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return "{" + entries.map(([k, v]) => JSON.stringify(k) + ":" + normalizeJson(v)).join(",") + "}";
  }
  throw new TypeError("정규화할 수 없는 값");
}

export type QuoteHashInput = {
  serviceId: ServiceId;
  offerRef: string;
  lines: QuoteLine[];
  amountAokrw: bigint;
  expiresAtMs: number;
};

export function computeQuoteHash(input: QuoteHashInput): Hex32 {
  const body = {
    serviceId: input.serviceId,
    offerRef: input.offerRef,
    lines: input.lines.map((l) => ({
      label: l.label,
      qty: l.qty,
      unitAokrw: l.unitAokrw,
      amountAokrw: l.amountAokrw,
    })),
    amountAokrw: input.amountAokrw,
    expiresAtMs: input.expiresAtMs,
  };
  // onchainServiceId는 keccak256(UTF-8 글)이다. 이름은 서비스 id용이지만 같은 함수라 쓴다 (shared가 keccak을 따로 내보내면 바꾼다).
  return onchainServiceId(normalizeJson(body));
}

/** 줄 하나: 금액 = 단가 x 수량 (interface.md). */
export function makeLine(label: string, qty: number, unitAokrw: bigint): QuoteLine {
  if (!Number.isInteger(qty) || qty < 1) throw new ConnectorError("NOT_FOUND", "수량은 1 이상의 정수여야 한다");
  return { label, qty, unitAokrw, amountAokrw: unitAokrw * BigInt(qty) };
}

/** 줄 합이 합계가 되도록 견적을 만들고 해시를 붙인다. */
export function buildQuote(args: {
  serviceId: ServiceId;
  offerRef: string;
  lines: QuoteLine[];
  expiresAtMs: number;
  cancelPolicy?: Quote["cancelPolicy"];
}): Quote {
  const amountAokrw = args.lines.reduce((sum, l) => sum + l.amountAokrw, 0n);
  const quote: Quote = {
    offerRef: args.offerRef,
    amountAokrw,
    lines: args.lines,
    expiresAtMs: args.expiresAtMs,
    quoteHash: computeQuoteHash({
      serviceId: args.serviceId,
      offerRef: args.offerRef,
      lines: args.lines,
      amountAokrw,
      expiresAtMs: args.expiresAtMs,
    }),
  };
  if (args.cancelPolicy) quote.cancelPolicy = args.cancelPolicy;
  return quote;
}

/** place 전에: 견적 내용과 해시가 맞고, 결제 증거가 이 견적을 가리키는지. 어긋나면 PRICE_CHANGED. */
export function assertPaidMatchesQuote(
  serviceId: ServiceId,
  errandRef: string,
  quote: Quote,
  paid: { errandRef: string; amountAokrw: bigint; quoteHash: Hex32 },
): void {
  const recomputed = computeQuoteHash({
    serviceId,
    offerRef: quote.offerRef,
    lines: quote.lines,
    amountAokrw: quote.amountAokrw,
    expiresAtMs: quote.expiresAtMs,
  });
  const linesSum = quote.lines.reduce((sum, l) => sum + l.amountAokrw, 0n);
  if (
    paid.errandRef !== errandRef ||
    recomputed.toLowerCase() !== quote.quoteHash.toLowerCase() ||
    paid.quoteHash.toLowerCase() !== quote.quoteHash.toLowerCase() ||
    paid.amountAokrw !== quote.amountAokrw ||
    linesSum !== quote.amountAokrw
  ) {
    throw new ConnectorError("PRICE_CHANGED", "결제 증거가 견적과 맞지 않는다");
  }
}
