/** OrderDetail 보드 (design/_incoming/2026-12-07/OrderDetail.dc.html, DR-70). 합계 글은 "담기 · 10,000원". 옵션 이름과 값 글은 서버가 쓴다. */
export const order = {
  addPrefix: "담기 · ",
  /** 매진 칸 (DevAnswers1209d): 값 자리 글과 화면 읽기 끝말 */
  soldOut: { value: "매진", hint: "고를 수 없음" },
} as const;
