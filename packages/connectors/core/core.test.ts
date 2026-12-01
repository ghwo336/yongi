import { describe, expect, it } from "vitest";
import { onchainServiceId, wonToAokrw } from "@yongi/shared";
import { ConnectorError } from "./errors";
import { assertPaidMatchesQuote, buildQuote, computeQuoteHash, makeLine, normalizeJson } from "./quote-hash";
import { roll } from "./helpers";
import { makePaid } from "./testing";

describe("normalizeJson", () => {
  it("키 순서가 달라도 같은 글, bigint는 문자열", () => {
    expect(normalizeJson({ b: 1n, a: [2, "x"] })).toBe('{"a":[2,"x"],"b":"1"}');
    expect(normalizeJson({ a: [2, "x"], b: 1n })).toBe(normalizeJson({ b: 1n, a: [2, "x"] }));
  });
  it("소수와 undefined 키는 받지 않거나 버린다", () => {
    expect(() => normalizeJson({ a: 1.5 })).toThrow(RangeError);
    expect(normalizeJson({ a: undefined, b: 1 })).toBe('{"b":1}');
  });
});

describe("quoteHash", () => {
  const lines = [makeLine("김밥", 2, wonToAokrw(3500n))];
  const base = { offerRef: "x", lines, expiresAtMs: 1000 };
  it("결정적이고 keccak(정규화 JSON)이다", () => {
    const q1 = buildQuote({ serviceId: "order-mock", ...base });
    const q2 = buildQuote({ serviceId: "order-mock", ...base });
    expect(q1.quoteHash).toBe(q2.quoteHash);
    expect(q1.quoteHash).toMatch(/^0x[0-9a-f]{64}$/);
    const json = normalizeJson({
      serviceId: "order-mock",
      offerRef: "x",
      lines: [{ label: "김밥", qty: 2, unitAokrw: wonToAokrw(3500n), amountAokrw: wonToAokrw(7000n) }],
      amountAokrw: wonToAokrw(7000n),
      expiresAtMs: 1000,
    });
    expect(q1.quoteHash).toBe(onchainServiceId(json));
  });
  it("서비스, 내용, 만료 중 하나만 달라도 해시가 달라진다", () => {
    const q = buildQuote({ serviceId: "order-mock", ...base });
    expect(buildQuote({ serviceId: "reservation-mock", ...base }).quoteHash).not.toBe(q.quoteHash);
    expect(buildQuote({ serviceId: "order-mock", ...base, expiresAtMs: 1001 }).quoteHash).not.toBe(q.quoteHash);
    expect(buildQuote({ serviceId: "order-mock", ...base, offerRef: "y" }).quoteHash).not.toBe(q.quoteHash);
  });
  it("합계는 줄 합, 금액은 bigint", () => {
    const q = buildQuote({ serviceId: "order-mock", ...base, lines: [...lines, makeLine("어묵", 1, wonToAokrw(2500n))] });
    expect(q.amountAokrw).toBe(wonToAokrw(9500n));
    expect(typeof q.amountAokrw).toBe("bigint");
    expect(computeQuoteHash({ serviceId: "order-mock", offerRef: "x", lines: q.lines, amountAokrw: q.amountAokrw, expiresAtMs: 1000 })).toBe(q.quoteHash);
  });
  it("수량이 정수가 아니면 거절", () => {
    expect(() => makeLine("a", 0, 1n)).toThrow(ConnectorError);
    expect(() => makeLine("a", 1.5, 1n)).toThrow(ConnectorError);
  });
});

describe("assertPaidMatchesQuote", () => {
  const q = buildQuote({ serviceId: "order-mock", offerRef: "x", lines: [makeLine("a", 1, 5n)], expiresAtMs: 1 });
  it("맞으면 통과, 금액, 해시, errandRef가 다르면 PRICE_CHANGED", () => {
    expect(() => assertPaidMatchesQuote("order-mock", "e1", q, makePaid("e1", q))).not.toThrow();
    expect(() => assertPaidMatchesQuote("order-mock", "e1", q, { ...makePaid("e1", q), amountAokrw: 4n })).toThrow(ConnectorError);
    expect(() => assertPaidMatchesQuote("order-mock", "e2", q, makePaid("e1", q))).toThrow(ConnectorError);
    expect(() => assertPaidMatchesQuote("order-mock", "e1", { ...q, amountAokrw: 6n }, makePaid("e1", q))).toThrow(ConnectorError);
  });
});

describe("roll", () => {
  it("같은 씨앗이면 같은 값, 0 이상 1 미만", () => {
    expect(roll("a")).toBe(roll("a"));
    expect(roll("a")).toBeGreaterThanOrEqual(0);
    expect(roll("a")).toBeLessThan(1);
    expect(roll("a")).not.toBe(roll("b"));
  });
});

describe("normalizeJson 추가 규칙", () => {
  it("Date, Map, 클래스 인스턴스는 거절", () => {
    expect(() => normalizeJson({ a: new Date(0) })).toThrow(TypeError);
    expect(() => normalizeJson(new Map())).toThrow(TypeError);
    expect(() => normalizeJson({ a: new (class X {})() })).toThrow(TypeError);
  });
  it("글은 NFC로: 조합형과 분해형이 같은 글", () => {
    expect(normalizeJson("한")).toBe(normalizeJson("한"));
  });
});

describe("bumpedUnit과 시험 포트", () => {
  it("10% 올리고 원 아래는 버린다", async () => {
    const { bumpedUnit } = await import("./helpers");
    expect(bumpedUnit(wonToAokrw(4500n))).toBe(wonToAokrw(4950n));
    expect(bumpedUnit(wonToAokrw(3333n))).toBe(wonToAokrw(3666n));
    expect(bumpedUnit(wonToAokrw(5n))).toBe(wonToAokrw(5n));
  });
  it("메모리 포트: 같은 errandRef 두 번째 환불은 거절", async () => {
    const { createMemoryMockPort } = await import("./testing");
    const port = createMemoryMockPort();
    await port.refund("order-mock", "e1");
    await expect(port.refund("order-mock", "e1")).rejects.toThrow();
  });
});
