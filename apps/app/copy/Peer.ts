/** 용이끼리 탭: PeerList, PeerEmpty, PeerThread, PeerThreadAgreed, MainPeerCard 보드 (2026-12-08e, 2026-12-09b). */
export const peer = {
  title: "용이끼리",
  /** {yongiSubject} = nameForms(user.yongiName).subject ("꽃용이가") */
  subTemplate: "{yongiSubject} 다른 용이와 나누는 이야기예요.",
  tabs: [
    { key: "live", label: "진행 중" },
    { key: "done", label: "끝남" },
  ],
  needsLabel: "내 확인이 필요해요",
  talkingLabel: "이야기 중",
  emptyTitle: "아직 다른 용이와 나눈 이야기가 없어요",
  /** {yongiName} = user.yongiName, {yongiSubject} = nameForms(user.yongiName).subject */
  emptyDescTemplate: "팔 물건이나 구할 물건을 {yongiName}에게 말하면, {yongiSubject} 다른 용이를 찾아 이야기해요.",
  prompts: [
    { icon: "tag", text: "안 쓰는 에어팟 팔아 줘" },
    { icon: "search", text: "중고 자전거 구해 줘" },
  ],
  doneEmpty: "끝난 이야기가 없어요",
} as const;
