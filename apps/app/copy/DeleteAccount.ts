/** DeleteAccount 보드 (design/_incoming/2026-11-30b/DeleteAccount.dc.html). 모두 고정 글. */
export const deleteAccount = {
  title: "계정 지우기",
  back: "뒤로",
  erasedLabel: "지워지는 것",
  erasedValue: "대화, 심부름 내역, 연결된 서비스, 알림 설정",
  keptLabel: "남는 것",
  keptValue: "마루 체인에 남은 결제 기록\n(누구도 지울 수 없어요)",
  wallet: "파우치 지갑과 그 안의 돈은 그대로예요.",
  confirm: "계정 지우기",
  keep: "그만둘래",
  /** DR-45 (Q-34): 진행 중 심부름이 있어 서버가 막았을 때 한 줄 (서버 ACCOUNT_HAS_RUNNING_ERRAND 글과 같다) */
  runningErrand: "아직 끝나지 않은 심부름이 있어요. 끝난 뒤에 지울 수 있어요.",
} as const;
