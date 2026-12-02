/** Me, MeNew 보드 (design/_incoming/2026-11-30b/Me.dc.html, MeNew.dc.html). 이름, 지갑 잔액, 인증 방법은 서버 글. */
export const me = {
  /** {name} = user.displayName, {count} = errands/stats doneCount */
  lineTemplate: "{name}님 심부름 {count}번 다녀왔어용",
  lineFirst: "아직 함께 다녀온 심부름이 없어용",
  wallet: "지갑",
  /** 중고 거래 줄 (인증한 사람만): 값 "파는 중 {n}" */
  market: "중고 거래",
  sellingTemplate: "파는 중 {n}",
  identity: "본인 인증",
  identityNone: "아직 안 했어요",
  species: "용이 바꾸기",
  alerts: "알림",
  explorer: "마루 체인 기록",
  services: "연결된 서비스",
  logout: "로그아웃",
  deleteAccount: "계정 지우기",
} as const;

/** Species 보드 (design/_incoming/2026-11-30b/Species.dc.html). 종 이름은 종 이름이고 사용자가 정한 이름이 아니다. */
export const speciesScreen = {
  title: "용이 바꾸기",
  back: "뒤로",
  names: { flower: "꽃용이", forest: "숲용이", water: "물용이", star: "별용이" },
  current: "지금 용이",
  change: "바꾸기",
  note: "바꿔도 심부름 기록과 권한은 그대로예요. 앱 색만 바뀌어요.",
} as const;
