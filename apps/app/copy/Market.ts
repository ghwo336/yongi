/** 중고 거래 보드들의 고정 글 (SellDraft, DealSeller, DealBuyer, DealHold, DealDone, PeerTalk, DisputeSheet). 줄과 말은 서버 글. */
export const market = {
  /** PhotoStrip 더하기 칸 읽기 글 (DisputeSheet 보드의 aria-label) */
  addPhoto: "사진 넣기",
  /** 사진이 0장일 때 더하기 칸 읽기 글 (DR-89) */
  addPhotoEmpty: "사진 넣기, 사진이 없어요",
  /** 사진 0장 안내 두 줄 (DR-89) */
  photoEmptyTitle: "사진을 넣어 주세요",
  photoEmptyHelp: "10장까지, 첫 사진이 대표",
  /** 꺼진 "올려 줘" 아래 이유 (DR-89): 사진 없음, 올리는 중, 실패만 */
  uploadNeedPhoto: "사진을 1장 넣으면 올릴 수 있어요",
  uploadWaiting: "사진을 올리는 중이에요",
  uploadFailed: "사진을 올리지 못했어요. 칸을 눌러 다시 올려 주세요",
  /** 꺼진 "올려 줘" 읽기 글 접미 (DR-89 "올려 줘, 사진을 1장 넣으면 올릴 수 있어요") */
  fromChatTemplate: "대화에서 보낸 사진 {n}장을 넣었어요",
  /** 사진 칸 읽기 글 "사진 {n}" (PhotoStrip.md 접근성). 올리는 중은 글 없이 PulseDots, 실패는 danger 테두리와 읽기 글 (DR-44) */
  photo: "사진",
  photoFailed: "사진 올리기 실패",
  /** DealSeller, DealBuyer, MyMarket: VerifiedMark 글 */
  verified: "본인 인증됨",
  /** DealHold */
  holdLabel: "판매자에게 가기까지",
  holdDaysTemplate: "{n}일 남았어요",
  holdHoursTemplate: "{h}시간 남았어요",
  /** DealDone */
  receipt: "마루 체인 영수증",
  starTemplate: "별 {n}개",
  /** 건네기 전에 받았어 (DR-106, MARKET_DEAL_NOT_HANDED): 카드는 그대로, 버튼 아래 info 한 줄. {subject} = 상대 용이 이름 + 이/가 */
  notHandedTemplate: '{subject} 아직 "건넸어"를 누르지 않았어요. 누르면 알려 드릴게요. 돈은 그대로 맡겨 둬요',
  /** 내 중고 거래 상세의 별점 묶음 (DR-106, DevAnswers1210): 안내 "별점은 {name}의 평판에 남아요", 매긴 뒤 한 줄 "내 별점" */
  rateHintTemplate: "별점은 {name}의 평판에 남아요",
  rateDoneLabel: "내 별점",
  /** MainPeerCard: 짧은 카드 아래 "이야기 보기" (이야기 화면으로) */
  openThread: "이야기 보기",
  /** CardFold 읽기 글 (DR-98): "제목, 상태" 뒤에 화면 읽기가 "버튼"을 붙인다. 상태 글의 가운뎃점은 쉼표로 읽는다 */
  foldLabelTemplate: "{title}, {status}",
} as const;

/** PhotoStrip 칸 읽기 글: 올리는 중과 올린 칸은 "사진 {n}", 실패는 "사진 올리기 실패". */
export const photoLabel = (n: number, state: "ready" | "uploading" | "failed"): string => (state === "failed" ? market.photoFailed : market.photo + " " + String(n));

/** DisputeSheet 보드 */
export const dispute = {
  title: "어떤 문제가 있어요?",
  reasons: { not_as_described: "설명과 달라요", broken: "고장 났어요", missing_parts: "구성품이 없어요", other: "다른 문제예요" },
  notePlaceholder: "자세히 적어 주세요 (안 적어도 돼요)",
  photoHelp: "사진이 있으면 판정이 빨라요",
  note: "판정이 끝날 때까지 돈은 그대로 묶여 있어요",
  submit: "이의 걸기",
  /** 접근성 라벨 "{title} 이의" */
  labelSuffix: "이의",
} as const;

/**
 * 판매자 "못 만났어" 시트 (Y-40, DR-107): 보드 DevAnswers1210 "판매자 못 만났어"(시트 전체), MarketWithdrawStates 6번(ActionRow 두 줄), 7번(거래 접기 확인) 타일.
 * 틀의 빈칸은 조사까지 붙인 값: {peerWith} "별용이와", {peer} "별용이", {mineSubject} "꽃용이가", {amountTopic} "85,000원은", {amountObject} "85,000원을".
 * {peer}는 상대(구매자) 용이, {mine}은 내(판매자) 용이 이름, 금액은 맡겨 둔 거래 금액.
 */
export const notMet = {
  titleTemplate: "{peerWith} 못 만났나요?",
  bodyTemplate: "맡겨 둔 {amountTopic} 아직 그대로예요.",
  rescheduleTitle: "다시 잡기",
  rescheduleSubTemplate: "{mineSubject} {peerWith} 새 날을 맞춰요. 돈은 그대로 맡겨 둬요",
  foldTitle: "거래 접기",
  foldSubTemplate: "{peer}에게 {amountObject} 모두 돌려줘요",
  /** 시트 맨 아래 12 muted (DevAnswers1210) */
  windowNote: "48시간 안에 새 날이 안 잡히면 거래를 접고 돌려줘요.",
  /** 거래 접기 확인 (Cancel 시트 꼴, MarketWithdrawStates 7번 타일) */
  foldConfirmTitleTemplate: "{amountObject} {peer}에게 모두 돌려줄까요?",
  foldConfirmBody: "거래를 접고 맡겨 둔 돈을 돌려줘요. 되돌릴 수 없어요.",
  foldConfirm: "돌려줘",
  foldCancel: "안 할래요",
} as const;

/** MyMarket 보드 */
export const myMarket = {
  title: "중고 거래",
  back: "뒤로",
  tabs: [
    { key: "selling", label: "파는 중" },
    { key: "wanting", label: "구하는 중" },
    { key: "done", label: "끝난 거래" },
  ],
  /** 만날 곳을 앞에 (RefFixes, DR-91): "합정역 · 180,000원". 곳이나 뒤 글이 없으면 있는 쪽만 */
  subTemplate: "{area} · {rest}",
  reputation: "내 평판",
  deals: "거래",
  stars: "별점",
  noShows: "약속 안 지킴",
  countTemplate: "{n}번",
  noStars: "아직 없어요",
  note: "최저가와 최고가는 나만 봐요",
  /** 탭이 비었을 때 (errands-tab-empty 모양) */
  empty: "아직 없어요",
  emptyHint: "대화에서 '이거 팔아 줘'라고 말해 보세요",
  /** DR-44 상태 글: 샀어요 / 팔렸어요 / 올림 / 구하는 중 / 환불됨 / 안 됨. "이야기 중"(matched)과 "내림"(withdrawn)은 DR-44 목록에 없어 보드 글 그대로 둔다 */
  status: { draft: "올림", listed: "올림", matched: "이야기 중", sold: "팔렸어요", withdrawn: "내림", wanting: "구하는 중", bought: "샀어요" },
  /** 거래 상태를 내 쪽에서 읽는다: 판매자 쪽은 "팔렸어요", 구매자 쪽은 "샀어요" */
  dealStatus: { buyer: { released: "샀어요", refunded: "환불됨", failed: "안 됨" }, seller: { released: "팔렸어요", refunded: "환불됨", failed: "안 됨" } },
} as const;
