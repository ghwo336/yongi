/**
 * 상대 물음 인용 카드와 답하는 중 띠 (DR-102, design/_incoming/2026-12-09f/DECISIONS.md 3절, AskSellerQuote 보드).
 * {subject} = 상대 용이 이름 + 이/가 ("별용이가"), {item} = 물건 이름, {name} = 상대 용이 이름 ("별용이").
 */
export const peerQuote = {
  headTemplate: "{subject} 물어봤어요 · {item}",
  replyLabel: "답하기",
  answeredTemplate: "답을 {name}에게 전했어요",
  /** 기한이 지나거나 거래가 끝나 닫힌 물음의 꼬리 줄 (DR-105, DevAnswers1210) */
  closedTail: "물음이 닫혔어요. 답하지 않아도 돼요",
  /** 입력칸 위 띠 (이름만 굵게) */
  replyingTemplate: "{name}에게 답하는 중",
  /** 띠의 x (읽기 글) */
  cancelLabel: "답하기 취소",
  /** 그 물음이 이미 닫혔거나 바뀌어서 전해지지 못했다 (MARKET_QUESTION_CLOSED): 내 말풍선 아래 한 줄 (DevAnswers1210 둘째 타일) */
  closedLabel: "이미 닫힌 물음이라 전하지 못했어요",
} as const;
