/** 중고 거래 보드들의 고정 글 (SellDraft, DealSeller, DealBuyer, DealHold, DealDone, PeerTalk, DisputeSheet). 줄과 말은 서버 글. */
export const market = {
  /** PhotoStrip 더하기 칸 읽기 글 (DisputeSheet 보드의 aria-label) */
  addPhoto: "사진 넣기",
  /** 사진 칸 읽기 글 "사진 {n}" (PhotoStrip.md 접근성). 올리는 중, 실패 상태의 읽기 글은 문서와 보드에 없다 (디자인 요청 대상) */
  photo: "사진",
  /** DealSeller, DealBuyer, MyMarket: VerifiedMark 글 */
  verified: "본인 인증됨",
  /** DealHold */
  holdLabel: "판매자에게 가기까지",
  holdDaysTemplate: "{n}일 남았어요",
  holdHoursTemplate: "{h}시간 남았어요",
  /** DealDone */
  receipt: "마루 체인 영수증",
  /** {name} = 상대 용이 이름 (market.rateFor) */
  rateTemplate: "{name}와 거래는 어땠어요?",
  starTemplate: "별 {n}개",
  /** PeerTalk: 접힌 앞의 말, 가격 안내 */
  olderTemplate: "앞의 말 {n}개",
  priceNote: "가격은 서로 정한 범위 안에서만 맞춰요",
} as const;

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
  priceTemplate: "보여 줄 가격 {price}",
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
  /** 보드와 문서(my-market.md)에 있는 상태 글: 올려 둠, 이야기 중, 팔림. 나머지(withdrawn, wanting, bought, 사는 쪽 거래 상태)는 문서에 글이 없다 (디자인 요청 대상, 임시 글) */
  status: { draft: "올려 둠", listed: "올려 둠", matched: "이야기 중", sold: "팔림", withdrawn: "내림", wanting: "구하는 중", bought: "샀어요" },
  /** 거래 상태를 내 쪽(buyer, seller)에서 읽는 임시 글 (문서에 없음) */
  dealStatus: { buyer: { released: "샀어요", refunded: "환불됨", failed: "안 됨" }, seller: { released: "팔림", refunded: "환불됨", failed: "안 됨" } },
} as const;
