/** TopUpEmpty 보드 (design/_incoming/2026-12-07/TopUpEmpty.dc.html, DR-58): 테스트 돈 받는 창구가 아직 안 열렸을 때. */
export const topUpEmpty = {
  back: "뒤로",
  title: "지금은 테스트 돈을\n받을 수 없어요",
  desc: "받기 창구가 아직 안 열렸어요. 열리면 여기서 바로 받을 수 있어요. 급하면 아래 주소로 테스트 OKRW를 보내도 잔액에 들어와요.",
  addressLabel: "내 지갑 주소",
  /** 큰 버튼 글 (DR-69, DevAnswers1209d: "주소 복사하기"). 작은 복사 아이콘은 화면 읽기에서 숨긴다 (같은 일) */
  copy: "주소 복사하기",
  /** 누르면 1.5초 동안 버튼이 체크 + 이 글, 화면 읽기도 한 번 알린다 */
  copied: "복사했어요",
} as const;
