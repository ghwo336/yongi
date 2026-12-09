/**
 * 데모 상대 (개발 전용). 내 용이가 다른 사람의 용이와 거래하는 모습을 실기기에서 보여 주려고 서버가 만드는 가짜 사용자들이다.
 * 가짜 사용자는 평범한 users 행이다: 지갑, 키, 파우치 계정이 없다 (돈을 쥘 수도 받을 수도 없다). 거래는 성사(합의)까지만 가고 결제(에스크로 넣기)는 하지 않는다.
 * 표시는 고정 id다: 이 파일의 id들만 데모 행이고, `--reset`은 이 id의 행과 그 이야기, 매물, 구하기만 지운다.
 * 금액은 원 단위 bigint다 (서버가 aokrw로 바꾼다).
 */
import type { Species } from "@yongi/shared";

/** 데모 사용자 표시 이름 접두어 (users.display_name). 사람 눈으로 데모 행을 알아보게 한다. */
export const DEMO_NAME_PREFIX = "[데모] ";

export type DemoBuyer = {
  id: string;
  yongiName: string;
  species: Species;
  /** 구매자가 사는 사람의 매물 가격(보여 준 가격)의 몇 퍼센트까지 낼지 (100 넘으면 보여 준 가격 이상). 서로 다른 값으로 가격이 맞기도 안 맞기도 하게 한다. */
  ceilingPercent: bigint;
  /** 구하기 조건 (구매자 용이가 이 조건으로 묻는다). */
  conditions: string[];
};

export type DemoSeller = {
  id: string;
  yongiName: string;
  species: Species;
  title: string;
  body: string;
  priceShownWon: bigint;
  floorWon: bigint;
  /** 자리 표시 사진 색 (0xRRGGBB). 진짜 사진이 아니라 단색 그림이다. */
  photoColor: number;
};

export const DEMO_BUYERS: readonly DemoBuyer[] = [
  { id: "de0de0de-0000-4000-8000-0000000000b1", yongiName: "하늘이", species: "water", ceilingPercent: 105n, conditions: ["직거래", "포장 그대로면 좋아요"] },
  { id: "de0de0de-0000-4000-8000-0000000000b2", yongiName: "단풍이", species: "forest", ceilingPercent: 95n, conditions: ["상태가 좋은 것", "저녁에 만날 수 있어요"] },
  { id: "de0de0de-0000-4000-8000-0000000000b3", yongiName: "별빛이", species: "star", ceilingPercent: 85n, conditions: ["가격 조금 깎아 주면 바로 살게요"] },
];

export const DEMO_SELLERS: readonly DemoSeller[] = [
  { id: "de0de0de-0000-4000-8000-0000000000c1", yongiName: "꽃잎이", species: "flower", title: "에어팟 프로 2세대", body: "정품이에요. 케이스에 잔흠집이 조금 있고 음질은 멀쩡해요.", priceShownWon: 150_000n, floorWon: 130_000n, photoColor: 0xe8d9f1 },
  { id: "de0de0de-0000-4000-8000-0000000000c2", yongiName: "냇물이", species: "water", title: "아이패드 미니 6세대 64GB", body: "화면 보호필름 붙여서 썼어요. 충전기 포함이에요.", priceShownWon: 480_000n, floorWon: 430_000n, photoColor: 0xd5e8f5 },
  { id: "de0de0de-0000-4000-8000-0000000000c3", yongiName: "솔이", species: "forest", title: "닌텐도 스위치 라이트", body: "본체와 충전기만 있어요. 조이스틱 상태 좋아요.", priceShownWon: 150_000n, floorWon: 120_000n, photoColor: 0xdcefd9 },
];

export const DEMO_BUYER_IDS: readonly string[] = DEMO_BUYERS.map((b) => b.id);
export const DEMO_SELLER_IDS: readonly string[] = DEMO_SELLERS.map((s) => s.id);
export const DEMO_USER_IDS: readonly string[] = [...DEMO_BUYER_IDS, ...DEMO_SELLER_IDS];

const DEMO_ID_SET: ReadonlySet<string> = new Set(DEMO_USER_IDS);
export const isDemoUserId = (userId: string): boolean => DEMO_ID_SET.has(userId);

/** 보여 준 가격(원)의 퍼센트를 100원 단위로 내림한 금액 (최소 100원). */
export function ceilingWonFor(shownWon: bigint, percent: bigint): bigint {
  const raw = (shownWon * percent) / 100n;
  const rounded = (raw / 100n) * 100n;
  return rounded < 100n ? 100n : rounded;
}
