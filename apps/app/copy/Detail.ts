/** Detail 보드 (design/_incoming/2026-11-30b/Detail.dc.html), DetailRefund 보드 (2026-12-07). */
export const detail = {
  back: "뒤로",
  receiptLink: "마루 체인 영수증",
  /** DetailRefund 보드 (DR-49): 환불된 심부름은 영수증 줄이 둘이다. 결제 영수증이 먼저, 환불 영수증이 다음. 환불 영수증만 있으면 그 줄만 */
  payReceiptLink: "결제 영수증",
  refundReceiptLink: "환불 영수증",
  cancel: "예약 취소",
  /** TrainTicket 보드: 열차 심부름일 때의 글 (errand.kind가 train) */
  cancelTrain: "예매 취소",
  /** {name} = user.yongiName */
  talkTemplate: "{name}에게 말하기",
  /** 통화 기록의 상대 쪽 이름 (Call 보드) */
  otherSide: "상대",
  /** 내 중고 거래 상세 맨 아래 (MarketWithdrawStates 보드, DR-112) */
  withdrawListing: "매물 내리기",
  withdrawWant: "구하기 그만두기",
  /** 성사 제안 뒤 (lock 13 + 13 muted) */
  withdrawLocked: "거래가 시작돼서 내릴 수 없어요",
  /** 확인 시트 버튼 (제목과 본문은 서버 글) */
  withdrawConfirmListing: "내리기",
  withdrawConfirmWant: "그만두기",
  withdrawCancel: "안 할래요",
} as const;
