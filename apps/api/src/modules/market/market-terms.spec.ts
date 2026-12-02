import type { MarketTerms } from "@yongi/shared";
import { keccak256 } from "viem";
import { describe, expect, it } from "vitest";
import { encodeMarketTerms, listingHash, marketQuoteHash } from "./market-terms";

const word = (hex: string): string => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const SELLER = "0x00000000000000000000000000000000000000a1";
const terms: MarketTerms = {
  errandRef: ("0x" + "11".repeat(32)) as `0x${string}`,
  seller: SELLER as `0x${string}`,
  amountAokrw: 85_000n * 10n ** 18n,
  shipBy: 1_800_000_000,
  listingHash: ("0x" + "22".repeat(32)) as `0x${string}`,
};

describe("MarketTerms 해시 (quoteHash)", () => {
  it("abi.encode(MarketTerms)는 정적 필드 다섯 칸을 32바이트씩 이어 붙인 것이다 (손으로 만든 값과 같다)", () => {
    const manual =
      "0x" + word(terms.errandRef) + word(terms.seller) + word(terms.amountAokrw.toString(16)) + word(terms.shipBy.toString(16)) + word(terms.listingHash);
    expect(encodeMarketTerms(terms)).toBe(manual);
  });

  it("quoteHash = keccak256(abi.encode(terms)): 손으로 이은 바이트의 keccak과 같다", () => {
    const manual = ("0x" + word(terms.errandRef) + word(terms.seller) + word(terms.amountAokrw.toString(16)) + word(terms.shipBy.toString(16)) + word(terms.listingHash)) as `0x${string}`;
    expect(marketQuoteHash(terms)).toBe(keccak256(manual));
  });

  it("어느 필드가 바뀌어도 해시가 바뀐다", () => {
    const base = marketQuoteHash(terms);
    const variants: MarketTerms[] = [
      { ...terms, errandRef: ("0x" + "12".repeat(32)) as `0x${string}` },
      { ...terms, seller: "0x00000000000000000000000000000000000000a2" as `0x${string}` }, // verify-allow: R10 시험용 가짜 주소
      { ...terms, amountAokrw: terms.amountAokrw + 1n },
      { ...terms, shipBy: terms.shipBy + 1 },
      { ...terms, listingHash: ("0x" + "23".repeat(32)) as `0x${string}` },
    ];
    for (const v of variants) expect(marketQuoteHash(v)).not.toBe(base);
  });

  it("금액은 uint128, shipBy는 uint64 범위 안이어야 한다", () => {
    expect(() => encodeMarketTerms({ ...terms, amountAokrw: 2n ** 128n })).toThrow();
    expect(() => encodeMarketTerms({ ...terms, shipBy: Number.MAX_SAFE_INTEGER })).not.toThrow();
  });
});

describe("listingHash", () => {
  const parts = { title: "에어팟 프로 2세대", body: "정품", photoIds: ["p1", "p2"], priceShownAokrw: 95_000n * 10n ** 18n, area: "합정" };
  it("같은 내용이면 같고, 내용이 바뀌면 달라진다. 사진 순서도 내용이다", () => {
    expect(listingHash(parts)).toBe(listingHash({ ...parts }));
    expect(listingHash({ ...parts, title: "에어팟" })).not.toBe(listingHash(parts));
    expect(listingHash({ ...parts, photoIds: ["p2", "p1"] })).not.toBe(listingHash(parts));
    expect(listingHash({ ...parts, priceShownAokrw: parts.priceShownAokrw + 1n })).not.toBe(listingHash(parts));
  });
});
