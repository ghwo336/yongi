/** CardStates 보드 (design/_incoming/2026-11-30b/CardStates.dc.html). 대화 카드 공통 상태 글. */
export const cardStates = {
  expiredLabel: "시간이 지났어요",
  signCancelNote: "파우치에서 취소했어요. 다시 누르면 이어서 해요",
  /** AskCard (DR-72): 질문 뒤에 내 말이 왔는데 선택지 중 하나가 아니었다 */
  askNotAnswered: "답하지 않았어요",
} as const;
