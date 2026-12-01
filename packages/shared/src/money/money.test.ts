import { describe, expect, it } from "vitest";
import { AppError } from "../errors/app-error";
import {
  AOKRW_PER_WON,
  AokrwStringSchema,
  MoneyParseError,
  UINT256_MAX,
  aokrwToString,
  aokrwToWon,
  formatWon,
  formatWonShort,
  parseAokrw,
  wonToAokrw,
} from "./index";

describe("aokrw bigint 왕복", () => {
  const samples = [
    0n,
    1n,
    AOKRW_PER_WON - 1n,
    AOKRW_PER_WON,
    9_000n * AOKRW_PER_WON,
    10n ** 24n,
    10n ** 24n + 7n,
    10n ** 30n + 123_456_789n,
    UINT256_MAX,
  ];

  it("문자열로 내렸다 올리면 같다 (10^24 이상, uint256 최댓값 포함)", () => {
    for (const value of samples) {
      expect(parseAokrw(aokrwToString(value))).toBe(value);
    }
  });

  it("JSON 왕복에서도 같다", () => {
    const json = JSON.stringify({ amount: aokrwToString(10n ** 24n + 7n) });
    const back = JSON.parse(json) as { amount: string };
    expect(parseAokrw(back.amount)).toBe(10n ** 24n + 7n);
  });

  it("MoneyParseError는 AppError이고 코드는 VALIDATION", () => {
    try {
      parseAokrw("1.5");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(MoneyParseError);
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).code).toBe("VALIDATION");
    }
  });

  it("부동소수점이 끼면 정밀도를 잃는 크기에서도 정확하다", () => {
    expect(aokrwToString(2n ** 70n + 1n)).toBe("1180591620717411303425");
  });

  it("잘못된 입력은 던진다", () => {
    for (const bad of ["", " 1", "1 ", "01", "-1", "+1", "1.5", "1e3", "0x10", "1,000", "1_000"]) {
      expect(() => parseAokrw(bad)).toThrow();
    }
    expect(() => parseAokrw(5 as unknown as string)).toThrow();
    expect(() => aokrwToString(-1n)).toThrow();
    expect(() => aokrwToString(5 as unknown as bigint)).toThrow();
  });

  it("zod 스키마는 같은 규칙", () => {
    expect(AokrwStringSchema.safeParse("0").success).toBe(true);
    expect(AokrwStringSchema.safeParse("123456789012345678901234567890").success).toBe(true);
    expect(AokrwStringSchema.safeParse("01").success).toBe(false);
    expect(AokrwStringSchema.safeParse("-5").success).toBe(false);
    expect(AokrwStringSchema.safeParse(5).success).toBe(false);
  });

  it("uint256 최댓값을 넘으면 거절 (스키마, 파서, 직렬화)", () => {
    const over = (UINT256_MAX + 1n).toString();
    expect(AokrwStringSchema.safeParse(UINT256_MAX.toString()).success).toBe(true);
    expect(AokrwStringSchema.safeParse(over).success).toBe(false);
    expect(AokrwStringSchema.safeParse("9".repeat(100)).success).toBe(false);
    expect(parseAokrw(UINT256_MAX.toString())).toBe(UINT256_MAX);
    expect(() => parseAokrw(over)).toThrow();
    expect(() => aokrwToString(UINT256_MAX + 1n)).toThrow();
  });

  it("원과 aokrw 변환: 원 아래는 버린다", () => {
    expect(wonToAokrw(9_000n)).toBe(9_000n * 10n ** 18n);
    expect(aokrwToWon(wonToAokrw(9_000n) + (AOKRW_PER_WON - 1n))).toBe(9_000n);
    expect(aokrwToWon(AOKRW_PER_WON - 1n)).toBe(0n);
  });
});

describe("formatWon 경계", () => {
  it("0과 1원 미만", () => {
    expect(formatWon(0n)).toBe("0원");
    expect(formatWon(1n)).toBe("0원");
    expect(formatWon(AOKRW_PER_WON - 1n)).toBe("0원");
  });

  it("1원부터", () => {
    expect(formatWon(AOKRW_PER_WON)).toBe("1원");
    expect(formatWon(wonToAokrw(999n))).toBe("999원");
    expect(formatWon(wonToAokrw(1_000n))).toBe("1,000원");
    expect(formatWon(wonToAokrw(9_000n))).toBe("9,000원");
    expect(formatWon(wonToAokrw(50_000n))).toBe("50,000원");
    expect(formatWon(wonToAokrw(1_000_000n))).toBe("1,000,000원");
  });

  it("원 아래는 반올림이 아니라 버림", () => {
    expect(formatWon(wonToAokrw(9_000n) + AOKRW_PER_WON - 1n)).toBe("9,000원");
  });

  it("아주 큰 값", () => {
    expect(formatWon(10n ** 24n)).toBe("1,000,000원");
    expect(formatWon(UINT256_MAX)).toBe(
      "115,792,089,237,316,195,423,570,985,008,687,907,853,269,984,665,640,564,039,457원",
    );
  });

  it("음수 (표시용 증감)", () => {
    expect(formatWon(-wonToAokrw(1_500n))).toBe("-1,500원");
  });
});

describe("formatWonShort", () => {
  const w = (won: bigint) => formatWonShort(wonToAokrw(won));
  it("만 단위", () => {
    expect(w(0n)).toBe("0원");
    expect(w(9_000n)).toBe("9,000원");
    expect(w(10_000n)).toBe("1만 원");
    expect(w(20_000n)).toBe("2만 원");
    expect(w(50_000n)).toBe("5만 원");
    expect(w(12_000n)).toBe("1만 2,000원");
    expect(w(100_000n)).toBe("10만 원");
    expect(w(150_000n)).toBe("15만 원");
    expect(w(99_999_999n)).toBe("9,999만 9,999원");
  });
  it("억 단위", () => {
    expect(w(100_000_000n)).toBe("1억 원");
    expect(w(150_000_000n)).toBe("1억 5,000만 원");
    expect(w(100_010_000n)).toBe("1억 1만 원");
    expect(w(100_000_001n)).toBe("1억 1원");
  });
  it("원 아래 버림, 음수", () => {
    expect(formatWonShort(wonToAokrw(10_000n) + 5n)).toBe("1만 원");
    expect(formatWonShort(-wonToAokrw(50_000n))).toBe("-5만 원");
  });
});
