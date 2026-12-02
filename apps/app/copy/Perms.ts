/** Perms 보드 (design/_incoming/2026-11-30b/Perms.dc.html). 한도, 기간, 쓴 돈, 메모는 서버 글. 이름 빈칸은 서버가 만든 조사 붙은 이름. */
export const perms = {
  title: "내 권한",
  stopAll: "모두 멈추기",
  /** {subject} = user.yongiNameForms.subject ("꽃용이가") */
  descTemplate: "서비스마다 {subject} 쓸 수 있는 돈이에요.",
  /** {name} = 서비스 이름 */
  switchTemplate: "{name} 권한",
  renew: "다시 받기",
  note: "끄거나 바꾸면 파우치에서 한 번 승인해요. 끝나는 날이 지나면 저절로 멈춰요.",
} as const;

/** PermsEmpty 보드. {name} = user.yongiName */
export const permsEmpty = {
  titleTemplate: "아직 {name}에게 맡긴\n서비스가 없어요",
  desc: "대화에서 처음 시키면 쓸 돈을 정하게 돼요.",
  action: "시키러 가기",
} as const;

/** Paused 보드. {subject} = user.yongiNameForms.subject */
export const paused = {
  titleTemplate: "{subject} 쉬는 중이에용",
  desc: "깨우기 전까지 아무 데도 돈을 안 써요.",
  action: "다시 깨우기",
} as const;

/** PausedHalf 보드 (서버만 멈춤) */
export const pausedHalf = {
  title: "앱에서는 멈췄어요",
  desc: "마루 체인에서도 멈추려면\n파우치에서 한 번 승인해 주세요.",
  action: "파우치로 마저 멈추기",
  secondary: "다시 켜기",
} as const;
