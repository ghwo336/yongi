/** Offline 보드 (design/_incoming/2026-11-30b/Offline.dc.html). 대화 위 Banner 글, 결제 전 멈춤 LiveCard 글. */
export const offline = {
  banner: "인터넷이 끊겼어요. 다시 연결되면 이어서 할게용.",
  pausedTitle: "잠깐 멈췄어요",
  pausedSub: "돈은 아직 안 나갔어요",
  /** OfflineLiveCard 보드 (2026-12-07, DR-50/51): 버튼이 있는 진행 카드(통화, 중고 거래)가 끊겼을 때. 카드는 그대로 두고 버튼만 비활성 */
  liveTag: "멈춤",
  /** 중고 거래 카드의 끊김 줄 (보드 글). 통화 카드는 끊김 안내(banner)와 같은 글 (통화 카드 줄 글은 보드에 없다, 디자인 요청) */
  liveMarketLine: "값은 마루 체인에 안전하게 묶여 있어요",
} as const;
