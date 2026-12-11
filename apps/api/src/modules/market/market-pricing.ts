/**
 * 성사가 검사 (Y-41, market.md 5). 성사가는 용이끼리 흥정해 한쪽이 받아들인 값이다 (예전의 두 한계 가격 가운데 값은 없앴다, Q-43 닫힘).
 * 받아들인 값이 판매자 최저가(floor) 이상, 구매자 최고가(ceiling) 이하, 공개 가격(shown) 이하이고 0보다 클 때만 성사가가 된다.
 * 결과는 맞다, 아니다 하나뿐이다 (어느 쪽 한계에 걸렸는지 내보내지 않는다).
 */
export function agreedPriceFits(price: bigint, floor: bigint, ceiling: bigint, shown: bigint): boolean {
  if (floor < 0n || ceiling < 0n || shown < 0n) throw new RangeError("가격은 음수일 수 없다");
  return price > 0n && price >= floor && price <= ceiling && price <= shown;
}
