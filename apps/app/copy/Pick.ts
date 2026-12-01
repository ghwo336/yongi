/** Pick, PickGate 보드 (design/_incoming/2026-11-30b/Pick.dc.html, PickGate.dc.html). 같은 글이다. */
export const pick = {
  title: ["같이 다닐 용이를", "골라 주세요"],
  desc: "하는 일은 똑같고, 앱 색이 용이를 따라가요.",
  /** 종 카드 순서(2 x 2)는 시안: 숲, 물, 꽃, 별. 종 이름은 처음 이름 값이기도 하다. */
  speciesNames: { forest: "숲용이", water: "물용이", flower: "꽃용이", star: "별용이" },
  nameLabel: "이름",
  cta: "이 용이로 할게요",
} as const;
