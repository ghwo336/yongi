/** 여러 보드가 같이 쓰는 글 (시안 그대로). */
export const common = {
  back: "뒤로",
  later: "나중에",
  /** StateLoading 보드의 내용 자리 읽기 글 (aria-label) */
  waiting: "기다리는 중",
  /** StateFail 보드 */
  loadFailed: "불러오지 못했어요",
  retry: "다시 시도",
  /** 시트 안 불러오기와 실패 (MoreStates 보드, DR-40) */
  sheetLoading: "불러오는 중",
  sheetFailed: "못 불러왔어요",
  /** 진행 카드의 확인 줄 읽기 앞글 (screens/chat/main.md, order-live.md `a11yPrefix`) */
  checkA11y: { pass: "확인됨", wait: "기다리는 중", todo: "아직" },
  /** 다녀옴 말풍선과 상세의 영수증 링크 (OrderDone, Main, Detail 보드) */
  receiptLink: "마루 체인 영수증",
  /** 열차 줄 읽기 낱말 (tech/app/ui/errand/TrainLeg.md "서울 08:00 출발, 부산 10:40 도착, KTX") */
  trainDep: "출발",
  trainArr: "도착",
  /** StepTimeline 줄 읽기 낱말 (tech/app/ui/errand/StepTimeline.md "각 줄에 상태") */
  stepState: { done: "끝남", now: "지금", todo: "아직" },
  /** TxRow 읽기 낱말 (tech/app/ui/money/TxRow.md "{이름}, {금액} 나감") */
  txDirection: { in: "들어옴", out: "나감" },
} as const;
