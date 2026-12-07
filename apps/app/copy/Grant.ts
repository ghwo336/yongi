/** Grant 보드 (design/_incoming/2026-11-30b/Grant.dc.html). */
export const grant = {
  /** {subject} = yongiNameForms.subject ("꽃용이가") */
  chipTemplate: "{subject} 물어봐용",
  /** {service} = ServicePerm.name */
  titleTemplate: "{service}에서 쓸 돈을\n정해 주세용",
  desc: "정한 만큼 안에서만 다녀올게용. 다녀오기 전에는 매번 한 번 물어볼게용.",
  perTxLabel: "한 번에",
  limitLabel: "합쳐서",
  /** {period} = "하루", "7일", "30일", {limit} = 서버 글 ("150,000원까지") */
  limitTemplate: "{period}에 {limit}",
  untilLabel: "끝나는 날",
  note: "이 약속은 마루 체인이 지켜요. 앱도 서버도 못 넘어요.",
  /** MoreStates 보드(2026-12-07)가 Grant 시트의 주 버튼 글을 "서명하고 켜기"로 보였다 (11-30b Grant 보드는 "파우치로 승인") */
  approve: "서명하고 켜기",
  /** 서명 취소 줄 (MoreStates 보드, 11-30b Grant 보드는 "다음에") */
  later: "안 할래요",
  /** 보드 aria-label */
  sheetLabel: "쓸 돈 정하기",
} as const;
