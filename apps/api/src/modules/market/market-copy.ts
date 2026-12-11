import { formatKstDate, formatKstDayTime, formatWon, withParticle } from "@yongi/shared";

/**
 * 중고 푸시 글 (제목과 본문). 정본은 design/_incoming/2026-12-07/DECISIONS.md DR-44, DR-46 표.
 * 글이 바뀌면 이 한 곳만 고친다. 예시 값이 아니라 거래의 실제 물건, 가격, 동네, 금액을 넣는다.
 * 표에 글이 없는 사건(건넸어요, 시간 못 맞춤, 판정 환불)은 표의 말투를 따라 임시로 지었다 (design-requests 대기).
 * 판매자 못 만났어(Y-40)의 글은 정본이 2026-12-11b DECISIONS 6절 (DR-108)이다.
 */
export interface PushCopy {
  title: string;
  body: string;
}

function placeOf(area: string): string {
  return area.trim() === "" ? "" : area.trim() + "에서 ";
}

export const PUSH = {
  /** 짝 생김 (양쪽). */
  match: (item: string): PushCopy => ({ title: "짝을 찾았어요", body: item + " 거래를 맞춰 보고 있어요." }),
  /** 판매자에게 묻기. */
  question: (item: string, question: string): PushCopy => ({
    title: "용이가 물어봐요",
    body: item + ', 구매자가 "' + question.trim() + '"라고 물어요. 알려 주면 이어 갈게요.',
  }),
  /** 가격 안 맞음 (양쪽). */
  failedPrice: (): PushCopy => ({ title: "이번엔 안 맞았어요", body: "가격이 맞지 않아 이번 거래는 접었어요." }),
  /** 만날 시간을 못 맞춤 (표에 없음, 임시). */
  failedTime: (): PushCopy => ({ title: "이번엔 안 맞았어요", body: "만날 시간이 맞지 않아 이번 거래는 접었어요." }),
  /** 한쪽이 안 팔래, 안 살래 하거나 같은 구하기의 다른 거래가 접힐 때 (표에 없음, 임시). */
  failedDeclined: (): PushCopy => ({ title: "이번엔 안 맞았어요", body: "이번 거래는 접었어요." }),
  /** 성사 제안, 판매자 확인. */
  confirmSeller: (item: string, priceAokrw: bigint): PushCopy => ({ title: "팔래요?", body: item + " " + formatWon(priceAokrw) + "에 거래가 맞았어요. 2시간 안에 정해 주세요." }),
  /** 판매자가 확인함, 구매자에게. */
  confirmBuyer: (): PushCopy => ({ title: "살래요?", body: "판매자가 확인했어요. 2시간 안에 결제해 주세요." }),
  /** 확인 기한 30분 전, 아직 안 누른 쪽에 한 번 (DR-111, 2026-12-11b DECISIONS 6절). */
  confirmSoon: (peerName: string, priceAokrw: bigint): PushCopy => ({
    title: "확인할 차례가 30분 남았어요",
    body: withParticle(peerName, "과/와") + " " + formatWon(priceAokrw) + "에 맞췄어요. 안 누르면 이야기가 끝나요",
  }),
  /** 확인 시간 지남 (양쪽). */
  failedExpired: (): PushCopy => ({ title: "시간이 지났어요", body: "정한 시간이 지나 이번 거래는 접었어요." }),
  /** 성사됨 (양쪽, 돈이 에스크로에 묶인 뒤). */
  funded: (meetAtMs: number, area: string): PushCopy => ({ title: "거래가 됐어요", body: formatKstDate(meetAtMs) + " " + placeOf(area) + "만나요." }),
  /** 약속 30분 전. */
  meetSoon: (item: string, area: string): PushCopy => ({ title: "곧 만나요", body: "30분 뒤 " + placeOf(area) + item + " 거래가 있어요." }),
  /** 약속 시각. */
  meetNow: (): PushCopy => ({ title: "만날 시간이에요", body: '건네면 "건넸어", 받으면 "받았어"를 눌러 주세요.' }),
  /** 판매자가 건넸어를 누름, 구매자에게 (표에 없음, 임시). */
  handed: (): PushCopy => ({ title: "건넸대요", body: '판매자가 건넸다고 눌렀어요. 받았으면 "받았어"를 눌러 주세요.' }),
  /** 판매자 노쇼 환불, 구매자에게. */
  refundedNoShow: (amountAokrw: bigint): PushCopy => ({ title: "돌려받았어요", body: "판매자가 건네지 않아 " + formatWon(amountAokrw) + "을 돌려받았어요." }),
  /** 판매자가 못 만났어 > 거래 접기로 접었다. 구매자에게 (Y-40, 2026-12-11b DECISIONS 6절 DR-108): "거래가 접혔어요 / {금액}을 돌려받았어요" */
  refundedSellerCancel: (amountAokrw: bigint): PushCopy => ({ title: "거래가 접혔어요", body: withParticle(formatWon(amountAokrw), "을/를") + " 돌려받았어요" }),
  /** 새 날이 48시간 안에 안 잡혀 접었다. 양쪽 (DR-108): 구매자 "{금액}을 돌려받았어요", 판매자 "{상대}에게 {금액}을 돌려줬어요" (상대 = 구매자 용이) */
  notMetExpiredBuyer: (amountAokrw: bigint): PushCopy => ({ title: "새 날이 안 잡혀 거래를 접었어요", body: withParticle(formatWon(amountAokrw), "을/를") + " 돌려받았어요" }),
  notMetExpiredSeller: (peerName: string, amountAokrw: bigint): PushCopy => ({ title: "새 날이 안 잡혀 거래를 접었어요", body: peerName + "에게 " + withParticle(formatWon(amountAokrw), "을/를") + " 돌려줬어요" }),
  /** 판매자가 못 만났다고 해서 새 날을 맞추는 중. 구매자에게 (DR-108): "{판매자 용이}가 못 만났다고 했어요 / {내 용이}가 새 날을 맞춰 볼게용. 맡긴 {금액}은 그대로예요" */
  notMet: (sellerYongi: string, myYongi: string, amountAokrw: bigint): PushCopy => ({
    title: withParticle(sellerYongi, "이/가") + " 못 만났다고 했어요",
    body: withParticle(myYongi, "이/가") + " 새 날을 맞춰 볼게용. 맡긴 " + withParticle(formatWon(amountAokrw), "은/는") + " 그대로예요",
  }),
  /** 새 날이 잡힘. 양쪽 (DR-108): "새 날이 잡혔어요 / {날짜} {시각}, {곳}" */
  rescheduled: (meetAtMs: number, place: string): PushCopy => ({ title: "새 날이 잡혔어요", body: formatKstDayTime(meetAtMs) + (place.trim() === "" ? "" : ", " + place.trim()) }),
  /** 운영자 판정으로 구매자에게 환불 (표에 없음, 임시). */
  refundedResolved: (amountAokrw: bigint): PushCopy => ({ title: "돌려받았어요", body: "운영자가 확인해서 " + formatWon(amountAokrw) + "을 돌려받았어요." }),
  /** 열리지 않은 거래의 결제 환불. */
  refundedUnopened: (amountAokrw: bigint): PushCopy => ({ title: "돌려받았어요", body: "열리지 않은 거래의 " + formatWon(amountAokrw) + "을 돌려받았어요." }),
  /** 접힌 거래가 늦게 열렸을 때 (DR-46). */
  refundedStuck: (amountAokrw: bigint): PushCopy => ({ title: "돌려받을 거예요", body: "거래가 늦게 열려서, 건넬 기한이 지나면 " + formatWon(amountAokrw) + "을 자동으로 돌려드려요." }),
  /** 자동 정산 또는 판정 정산, 판매자에게. */
  released: (amountAokrw: bigint): PushCopy => ({ title: "정산됐어요", body: "거래가 끝나 " + formatWon(amountAokrw) + "이 지갑에 들어왔어요." }),
  /** 이의 들어옴, 판매자에게. */
  disputed: (): PushCopy => ({ title: "이의가 들어왔어요", body: "구매자가 이의를 걸었어요. 운영자가 확인할 거예요." }),
} as const;

/** 대화 안 안내 한 줄 (DR-46). 거래 대화의 용이 말로 낸다. */
export const STUCK_FUNDED_LINE = "거래가 늦게 열렸어용. 기한이 지나면 돈은 자동으로 돌아와용.";

/** 용이끼리 이야기 안 시스템 줄 (DR-44, 사람 말이 아니다). */
export const PEER_SYSTEM_LINES = {
  priceMismatch: "가격이 안 맞았어요",
  timeMismatch: "만날 시간을 못 맞췄어요",
  agreed: "값과 약속을 맞췄어요",
  expired: "기한이 지났어요",
} as const;

/**
 * 판매자 대화에 싣는 용이 물음 말풍선 (판매 심부름에 묶는다, DR-102). 고정 글과 판매자 자기 매물 제목, 상대 용이 이름뿐이다: 구매자가 쓴 물음 글은 넣지 않는다 (인용 카드 `peer_question`과 푸시 본문에만 있다).
 * 이 말풍선은 대화 기록으로 저장되어 다음 차례의 모델 입력에 용이 말로 되돌아간다. 물음 글이 거기 들어가면 거르지 않은 구매자 글이 모델에 그대로 가는 길이 된다.
 */
const oneLineOf = (text: string, max: number): string => text.replace(/[\r\n\t<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
export const OWNER_ASK_BUBBLE = (listingTitle: string, peerName: string): string => oneLineOf(listingTitle, 40) + " 거래에서 " + withParticle(oneLineOf(peerName, 20), "이/가") + " 물어본 게 있어용. 답해 주면 전할게용.";

/** 이 말풍선인가 (물음 말풍선은 구매자가 고른 상대 이름을 담고 있다, 모델 기록에서는 아래 고정 글로 바꾼다) */
export const isOwnerAskBubble = (text: string): boolean => text.includes(" 거래에서 ") && text.endsWith(" 물어본 게 있어용. 답해 주면 전할게용.");
/** 모델 기록에 대신 들어가는 글: 상대 이름도 물건 이름도 없다 (구매자가 고른 이름이 판매자 쪽 모델 입력에 용이 말로 되돌아가지 않게) */
export const OWNER_ASK_BUBBLE_FOR_MODEL = "거래 상대 용이가 물어본 게 있다고 알렸어용.";
