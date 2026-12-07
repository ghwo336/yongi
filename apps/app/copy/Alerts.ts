/** Alerts 보드 (design/_incoming/2026-11-30b/Alerts.dc.html). */
export const alerts = {
  title: "알림",
  back: "뒤로",
  rows: {
    storeAccepted: { title: "가게가 받았을 때", desc: "예약 확인, 주문 접수" },
    done: { title: "다녀왔을 때", desc: "결과와 영수증" },
    failed: { title: "못 갔을 때", desc: "이유와 할 수 있는 것" },
    subscriptionReminder: { title: "정기 결제 하루 전", desc: "커피 구독 같은 것" },
  },
  /** DR-45: 목록 위 한 줄. {subject} = user.yongiNameForms.subject ("꽃용이가", 이/가는 이름 받침에 맞다) */
  introTemplate: "{subject} 보내는 알림",
  /** {subject} = user.yongiNameForms.subject ("꽃용이가") */
  noteTemplate: "한도를 넘어서 물어볼 때는 알림을 끌 수 없어요. {subject} 답을 기다려야 하거든용.",
} as const;

/** AlertsOff 보드 (design/_incoming/2026-11-30b/AlertsOff.dc.html). 기기 설정에서 알림이 꺼져 있을 때 */
export const alertsOff = {
  text: "기기 설정에서 알림이 꺼져 있어요",
  openSettings: "설정 열기",
} as const;
