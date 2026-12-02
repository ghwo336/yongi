/**
 * 푸시 글 (notifications.md 표에 종류만 있고 글은 시안에 없다: 고른 값이다, 보고 대상). 금액과 가게 이름은 넣어도 되지만 연락처, 주소, 한계 가격은 넣지 않는다.
 */
export const PUSH = {
  confirmSeller: { title: "살 사람을 찾았어요", body: "이대로 팔지 확인해 주세요" },
  confirmBuyer: { title: "맞는 물건을 찾았어요", body: "이걸로 살지 확인해 주세요" },
  failedPrice: { title: "가격이 안 맞았어요", body: "다시 찾아볼게요" },
  failedTime: { title: "성사가 안 됐어요", body: "다시 찾아볼게요" },
  failedExpired: { title: "기한이 지나 성사가 안 됐어요", body: "다시 찾아볼게요" },
  meetSoon: { title: "약속이 30분 남았어요", body: "건네고 받을 준비를 해 주세요" },
  handed: { title: "판매자가 건넸대요", body: "받았으면 받았어를 눌러 주세요" },
  released: { title: "거래가 끝났어요", body: "3일이 지나 판매자에게 정산됐어요" },
  refundedNoShow: { title: "돈이 돌아와요", body: "판매자가 건네지 않아 환불돼요" },
  refundedResolved: { title: "판정이 났어요", body: "돈이 구매자에게 돌아가요" },
  settledResolved: { title: "판정이 났어요", body: "판매자에게 정산돼요" },
  disputed: { title: "이의가 걸렸어요", body: "운영자가 살펴보고 정해요" },
  question: { title: "상대 용이가 물어봤어요", body: "모르는 것이라 대신 답해 주세요" },
} as const;

export const SYSTEM_LINES = {
  priceMismatch: "가격이 안 맞았어요",
  noSlot: "만날 시간을 못 맞췄어요",
  matched: "값과 약속을 맞췄어요",
  expired: "기한이 지났어요",
} as const;
