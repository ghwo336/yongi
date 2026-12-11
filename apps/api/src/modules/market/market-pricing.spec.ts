import { wonToAokrw } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { agreedPriceFits } from "./market-pricing";

const won = (n: number): bigint => wonToAokrw(BigInt(n));

describe("agreedPriceFits (흥정 성사가 검사, Y-41)", () => {
  it("최저가 이상, 최고가 이하, 공개 가격 이하이면 성사가가 된다 (경계 포함)", () => {
    expect(agreedPriceFits(won(85_000), won(80_000), won(90_000), won(95_000))).toBe(true);
    expect(agreedPriceFits(won(80_000), won(80_000), won(90_000), won(95_000))).toBe(true);
    expect(agreedPriceFits(won(90_000), won(80_000), won(90_000), won(95_000))).toBe(true);
  });

  it("최저가 밑, 최고가 위, 공개 가격 위, 0원은 안 된다", () => {
    expect(agreedPriceFits(won(79_999), won(80_000), won(90_000), won(95_000))).toBe(false);
    expect(agreedPriceFits(won(90_001), won(80_000), won(90_000), won(95_000))).toBe(false);
    expect(agreedPriceFits(won(96_000), won(80_000), won(200_000), won(95_000))).toBe(false);
    expect(agreedPriceFits(0n, 0n, won(90_000), won(95_000))).toBe(false);
  });

  it("두 한계가 안 겹치면 어떤 값도 안 된다", () => {
    expect(agreedPriceFits(won(80_000), won(80_000), won(79_999), won(95_000))).toBe(false);
  });

  it("음수 한계는 던진다", () => {
    expect(() => agreedPriceFits(won(1), -1n, won(1), won(1))).toThrow(RangeError);
  });
});
