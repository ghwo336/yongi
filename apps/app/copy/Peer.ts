/** 용이끼리 탭: PeerList, PeerEmpty, PeerThread, PeerThreadAgreed, MainPeerCard 보드 (2026-12-08e, 2026-12-09b, 2026-12-09c). */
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
  /** 진행 중 탭 셋째 묶음 (DR-97): 거래 중, 확인 중 줄 */
  tradingLabel: "거래 중",
  /** 진행 중 탭 맨 아래 묶음 (PeerListWaiting 보드, DR-111): 짝이 아직 없는 매물, 구하기 */
  waitingLabel: "상대 찾는 중",
  /** 상대 찾는 중 줄의 꼬리표 */
  waitingStatus: "상대 찾는 중",
  emptyTitle: "아직 다른 용이와 나눈 이야기가 없어요",
  /** {yongiName} = user.yongiName, {yongiSubject} = nameForms(user.yongiName).subject */
  emptyDescTemplate: "팔 물건이나 구할 물건을 {yongiName}에게 말하면, {yongiSubject} 다른 용이를 찾아 이야기해요.",
  prompts: [
    { icon: "tag", text: "안 쓰는 에어팟 팔아 줘" },
    { icon: "search", text: "중고 자전거 구해 줘" },
  ],
  doneEmpty: "끝난 이야기가 없어요",
  /** PeerThreadRow 상태 글 (서버 상태 -> 글) */
  statusLabels: {
    talking: "이야기 중",
    haggling: "흥정 중",
    needs_you: "내 확인 필요",
    trading: "거래 중",
    checking: "확인 중",
    sold: "팔았어요",
    bought: "샀어요",
    mismatch: "안 맞았어요",
    closed: "이야기가 끝났어요",
    refunded: "환불됐어요",
  },
  /** PeerThreadRow 때 글: 한 시간 안은 분, 하루 안은 시간, 그 뒤는 서버가 준 날짜 글 */
  time: { now: "방금", minutesTemplate: "{n}분 전", hoursTemplate: "{n}시간 전" },
  /** 마지막 말 앞에 이름: "{name}: {text}" */
  lastTemplate: "{name}: {text}",
  /** 흥정 말이면 값을 붙인다 (DR-109): "{name}: {text} · {price}" */
  lastOfferTemplate: "{name}: {text} · {price}",
  /** PeerThread 머리 (PeerThread 보드) */
  back: "뒤로",
  /** "{theirs}와 {mine}": 조사는 withParticle */
  watchOnly: "사람은 보기만 해요",
  /** {yongiName} = user.yongiName */
  talkTemplate: "{yongiName}에게 말하기",
  /** PeerThreadAgreed 보드: 내 확인 필요 판 */
  needs: { title: "가격이 맞았어요.", body: "대화에서 확인하면 거래가 시작돼요.", action: "확인하러 가기" },
  /** 끝난 이야기 맨 아래 한 줄 (DR-97): 팔았어요, 샀어요는 거래를 마쳤어요, 환불됐어요는 환불로 끝났어요, 그 밖은 이야기가 끝났어요. {date}는 짧은 꼴 ("12월 3일(수)") */
  endedTemplates: {
    sold: "거래를 마쳤어요 · {date}",
    bought: "거래를 마쳤어요 · {date}",
    refunded: "환불로 끝났어요 · {date}",
    mismatch: "이야기가 끝났어요 · {date}",
    closed: "이야기가 끝났어요 · {date}",
  },
} as const;
