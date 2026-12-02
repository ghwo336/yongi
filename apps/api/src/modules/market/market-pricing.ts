import { AOKRW_PER_WON } from "@yongi/shared";

/**
 * 성사가 (market.md 5, Q-43 Claude 제안). 두 한계 가격을 보는 유일한 함수 (판매자 최저가 floor, 구매자 최고가 ceiling).
 * 겹치면(ceiling >= floor) 두 값의 가운데 값을 원 단위로 내림하고, 판매자 공개 가격(shown)을 넘지 않는다.
 * 내림이 최저가 밑으로 내려가면 최저가를 쓴다 (판매자는 최저가 밑으로는 안 판다). 안 겹치면 값이 없다.
 * 결과에는 겹침 여부와 성사가만 있다 (상대 한계 가격을 되짚을 수 없게 중간 값은 내보내지 않는다).
 */
export type PriceResult = { overlap: false } | { overlap: true; price: bigint };

export function priceFor(floor: bigint, ceiling: bigint, shown: bigint): PriceResult {
  if (floor < 0n || ceiling < 0n || shown < 0n) throw new RangeError("가격은 음수일 수 없다");
  if (ceiling < floor) return { overlap: false };
  const middle = ((floor + ceiling) / 2n / AOKRW_PER_WON) * AOKRW_PER_WON;
  let price = middle < floor ? floor : middle;
  if (price > shown) price = shown;
  // 공개 가격이 최저가보다 낮게 적힌 잘못된 매물이면 팔 수 없다 (열 때 막는다, 여기서도 방어)
  if (price < floor) return { overlap: false };
  return { overlap: true, price };
}
