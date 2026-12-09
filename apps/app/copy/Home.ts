/** Home 보드 (design/_incoming/2026-11-30b/Home.dc.html)와 대화 화면 공통 (screens/_index.md "대화 화면 공통"). */
export const home = {
  /** {name} = user.displayName */
  greetingTemplate: "안녕하세용 {name}님! 오늘은 뭐 다녀올까용?",
  promptsLabel: "이렇게 시켜 보세요",
  prompts: [
    { icon: "reserve", text: "금요일 저녁 4명 고깃집 잡아 줘" },
    { icon: "order", text: "점심 늘 먹던 걸로 시켜 줘" },
    { icon: "subscribe", text: "매주 월요일 아침 커피 구독해 줘" },
  ],
  /** {yongiName} = user.yongiName */
  placeholderTemplate: "{yongiName}에게 시키기",
  micLabel: "말로 시키기",
  /** ComposerTyping 보드 */
  sendLabel: "보내기",
  menuLabel: "메뉴",
  /** Bubble speakerLabel (내 말풍선) */
  speakerMe: "나",
  tabLabels: { chat: "대화", errands: "심부름 내역", peers: "용이끼리", perms: "내 권한", me: "나" },
  /** iOS는 tablist 안 칸의 "n번째"를 스스로 읽지 않아(RN 역할 tablist에 트레이트 없음) 칸 값으로 읽어 준다. 예: "5개 중 2번째" */
  tabPosition: (position: number, count: number): string => String(count) + "개 중 " + String(position) + "번째",
  /** 용이끼리 칸 점 (DR-88): 내 확인 필요가 있을 때 칸을 읽는 글 */
  peersBadgeLabel: "용이끼리, 확인할 것 있음",
} as const;
