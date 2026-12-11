/** Errands, ErrandsEmpty, ErrandsTabEmpty 보드. */
export const errands = {
  title: "심부름",
  tabs: [
    { key: "all", label: "전체" },
    { key: "running", label: "하는 중" },
    { key: "done", label: "다녀옴" },
    { key: "failed", label: "못 감" },
  ],
  /** 하는 중 묶음 제목 (SectionLabel) */
  runningLabel: "하는 중",
  /** 하는 중 탭의 중고 묶음 제목 (ErrandsMarket 보드, DR-110) */
  marketLabel: "중고",
  emptyTitle: "아직 다녀온 심부름이 없어용",
  emptyDesc: "대화에서 처음 시켜 보세요",
  emptyAction: "시키러 가기",
  /** 탭별 빈 글 (ErrandsTabEmpty 보드 + 디자인 세션 확정 문구) */
  tabEmpty: { running: "지금 다녀오는 심부름이 없어용", done: "아직 다녀온 심부름이 없어용", failed: "못 간 심부름이 없어용" },
} as const;
