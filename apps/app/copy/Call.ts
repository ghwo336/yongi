/** 전화 보드의 고정 글 (RefundConfirm, CallInterject, RefundHandoff, Call 보드). 줄, 제목, 버튼 글은 서버 카드의 글. */
export const call = {
  /** 통화 자막의 상대 쪽 이름 (Call 보드) */
  otherSide: "상대",
  /** RefundConfirm 보드: `shareable`이 있을 때 흰 판 안 제목 */
  shareHeader: "상담원에게 말해도 되는 것",
  /** CallInterject 보드: 통화 중 입력창 글과 말풍선 아래 줄. {name} = user.yongiName */
  interjectPlaceholderTemplate: "통화 중인 {name}에게 전하기",
  interjectedTemplate: "통화 중인 {name}에게 전했어요",
  /** RefundHandoff 보드: 카드 밖 한 줄. {topic} = user.yongiNameForms.topic ("꽃용이는") */
  handoffNoteTemplate: "곧 전화가 와요. 받으면 {topic} 빠질게요",
} as const;
