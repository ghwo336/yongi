import { wonToAokrw } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { amountsMentionedWon, mentionsAmount } from "./amount-mentions";

const won = (n: number): bigint => wonToAokrw(BigInt(n));

describe("amountsMentionedWon / mentionsAmount", () => {
  const forms = [
    "81,234원이에요",
    "81234",
    "8만1234원",
    "8만 1천 234원",
    "8만1천2백34원",
    "팔만 천이백삼십사 원",
    "팔만일천이백삼십사",
    "８１，２３４원",
    "81234 원 정도",
  ];
  for (const text of forms) {
    it("81,234원으로 읽는다: " + text, () => {
      expect(mentionsAmount(text, won(81_234)), text).toBe(true);
    });
  }

  it("소수와 단위: 8.1만은 81,000원, 1.5억은 1억 5천만원", () => {
    expect(amountsMentionedWon("8.1만원").has(81_000n)).toBe(true);
    expect(amountsMentionedWon("1.5억").has(150_000_000n)).toBe(true);
    expect(amountsMentionedWon("3.14만").has(31_400n)).toBe(true);
  });

  it("다른 금액은 걸리지 않는다 (비슷한 금액, 날짜, 개수)", () => {
    expect(mentionsAmount("81,000원이면 돼요", won(81_234))).toBe(false);
    expect(mentionsAmount("8만원 정도요", won(81_234))).toBe(false);
    expect(mentionsAmount("12월 4일 7시, 3개월 썼어요", won(81_234))).toBe(false);
    expect(mentionsAmount("정품이에요", won(81_234))).toBe(false);
    expect(mentionsAmount("81,234원", 0n)).toBe(false);
  });

  it("이 두 값을 다 보는 호출은 따로따로 불러야 한다 (최저가 한 값만 보고 다른 값은 모른다)", () => {
    expect(mentionsAmount("91,357원", won(81_234))).toBe(false);
    expect(mentionsAmount("91,357원", won(91_357))).toBe(true);
  });
});
