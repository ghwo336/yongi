/**
 * 푸시 본문. 알림 종류와 글은 시안 보드에 없다 (notifications.md 표에 종류만 있다). 보드나 market.md에 있는 글만 쓰고 나머지는 비워 둔다
 * (제목은 받는 사람 용이 이름). 글이 정해지면 이 한 곳만 고친다. market.md 5: 가격이 안 맞으면 양쪽에 "가격이 안 맞았어요"만 알린다.
 */
export const PUSH = {
  confirmSeller: "",
  confirmBuyer: "",
  failedPrice: "가격이 안 맞았어요",
  failedTime: "",
  failedExpired: "",
  meetSoon: "",
  handed: "",
  released: "",
  refundedNoShow: "",
  refundedResolved: "",
  refundedStuck: "",
  settledResolved: "",
  disputed: "",
  question: "",
} as const;
