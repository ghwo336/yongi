/** 중고 거래 보드들의 고정 글 (SellDraft, DealSeller, DealBuyer, DealHold, DealDone, PeerTalk, DisputeSheet). 줄과 말은 서버 글. */
export const market = {
  /** PhotoStrip 더하기 칸 읽기 글 (DisputeSheet 보드의 aria-label) */
  addPhoto: "사진 넣기",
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
  /** PeerTalk: 접힌 앞의 말, 가격 안내 */
  olderTemplate: "앞의 말 {n}개",
  priceNote: "가격은 서로 정한 범위 안에서만 맞춰요",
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
