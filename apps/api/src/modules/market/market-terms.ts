import { encodeAbiParameters, keccak256 } from "viem";
import type { Address, Hex } from "viem";
import type { MarketTerms } from "@yongi/shared";

/**
 * 에스크로 조건 MarketTerms의 해시 = ErrandRouter.pay의 quoteHash (escrow.md, Y-16 2).
 * `keccak256(abi.encode(MarketTerms))`, 필드 순서는 컨트랙트 구조체와 같다: (errandRef, seller, amount, shipBy, listingHash).
 */
const MARKET_TERMS_PARAMS = [
  {
    type: "tuple",
    components: [
      { name: "errandRef", type: "bytes32" },
      { name: "seller", type: "address" },
      { name: "amount", type: "uint128" },
      { name: "shipBy", type: "uint64" },
      { name: "listingHash", type: "bytes32" },
    ],
  },
] as const;

export function encodeMarketTerms(terms: MarketTerms): Hex {
  return encodeAbiParameters(MARKET_TERMS_PARAMS, [
    { errandRef: terms.errandRef as Hex, seller: terms.seller as Address, amount: terms.amountAokrw, shipBy: BigInt(terms.shipBy), listingHash: terms.listingHash as Hex },
  ]);
}

export function marketQuoteHash(terms: MarketTerms): Hex {
  return keccak256(encodeMarketTerms(terms));
}

/** 매물 내용의 해시 (listingHash): 제목, 설명, 사진 id, 공개 가격, 동네를 정해진 순서로 묶는다. 최저가는 들어가지 않는다. */
export function listingHash(parts: { title: string; body: string; photoIds: readonly string[]; priceShownAokrw: bigint; area: string }): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "string" }, { type: "string" }, { type: "string[]" }, { type: "uint256" }, { type: "string" }],
      [parts.title, parts.body, [...parts.photoIds], parts.priceShownAokrw, parts.area],
    ),
  );
}
