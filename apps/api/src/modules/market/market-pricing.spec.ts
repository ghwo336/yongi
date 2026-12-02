import { AOKRW_PER_WON, wonToAokrw } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { priceFor } from "./market-pricing";

const won = (n: number): bigint => wonToAokrw(BigInt(n));

describe("priceFor (성사가)", () => {
  it("겹치면 두 한계의 가운데 값", () => {
    expect(priceFor(won(80_000), won(90_000), won(95_000))).toEqual({ overlap: true, price: won(85_000) });
  });

  it("가운데 값이 공개 가격을 넘으면 공개 가격까지", () => {
    expect(priceFor(won(80_000), won(200_000), won(95_000))).toEqual({ overlap: true, price: won(95_000) });
  });

  it("안 겹치면 값이 없다 (최고가 < 최저가), 경계는 겹침", () => {
    expect(priceFor(won(80_000), won(79_999), won(95_000))).toEqual({ overlap: false });
    expect(priceFor(won(80_000), won(80_000), won(95_000))).toEqual({ overlap: true, price: won(80_000) });
  });

  it("가운데 값은 원 단위로 내림한다", () => {
    // (80001 + 90000) / 2 = 85000.5원 -> 85000원
    expect(priceFor(won(80_001), won(90_000), won(95_000))).toEqual({ overlap: true, price: won(85_000) });
    // 1원 차이: (80000 + 80001) / 2 = 80000.5 -> 80000이지만 최저가 밑이 아니다
    expect(priceFor(won(80_000), won(80_001), won(95_000))).toEqual({ overlap: true, price: won(80_000) });
  });

  it("내림이 최저가 밑으로 내려가면 최저가를 쓴다 (판매자는 최저가 밑으로 안 판다)", () => {
    const floor = won(80_000) + AOKRW_PER_WON / 4n; // 80000.25원
    const ceiling = won(80_000) + AOKRW_PER_WON / 2n; // 80000.5원
    const result = priceFor(floor, ceiling, won(95_000));
    expect(result).toEqual({ overlap: true, price: floor });
  });

  it("공개 가격이 최저가보다 낮게 잘못 적힌 매물은 겹치지 않는다", () => {
    expect(priceFor(won(80_000), won(90_000), won(70_000))).toEqual({ overlap: false });
  });

  it("결과에는 겹침과 성사가만 있다 (한계 가격 값이 새지 않는다)", () => {
    const result = priceFor(won(81_234), won(90_000), won(95_000));
    expect(Object.keys(result).sort()).toEqual(["overlap", "price"]);
    expect(JSON.stringify(result, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).not.toContain(won(81_234).toString());
  });

  it("음수는 던진다", () => {
    expect(() => priceFor(-1n, 1n, 1n)).toThrow(RangeError);
  });

  it("아주 큰 값도 정확하다 (bigint)", () => {
    const big = 2n ** 120n;
    const r = priceFor(big, big + AOKRW_PER_WON * 10n, big * 2n);
    expect(r.overlap).toBe(true);
  });
});
