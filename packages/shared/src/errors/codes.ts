import { z } from "zod";

/** 거절과 실패 코드 (docs/wiki/tech/money/errors.md). 체인, 파우치, 서버, 전화, 연결의 거절을 이 하나로 모은다. */
export const AppErrorCode = z.enum([
  "CHAIN_PER_TX_LIMIT",
  "CHAIN_LIMIT_UNSET",
  "CHAIN_SERVICE_PERIOD_LIMIT",
  "CHAIN_SERVICE_PER_TX",
  "CHAIN_SERVICE_DISABLED",
  "CHAIN_SERVICE_EXPIRED",
  "MARKET_LISTING_CLOSED",
  "MARKET_DEAL_EXPIRED",
  /** 구매자가 "받았어"를 눌렀는데 판매자가 아직 "건넸어"를 누르지 않았다 (거래는 funded, 돈은 그대로 맡겨져 있다, DR-106). 기한이 지난 것과 다르다. */
  "MARKET_DEAL_NOT_HANDED",
  /** 판매자가 "못 만났어 > 다시 잡기"를 눌렀는데 이 거래는 이미 두 번 다시 잡았다 (에스크로 MAX_RESCHEDULES). "거래 접기"는 아직 된다 (Y-40). */
  "MARKET_RESCHEDULE_LIMIT",
  "MARKET_DISPUTE_CLOSED",
  /** 상대 물음에 답하려 했는데 그 물음이 이미 닫혔거나(답함, 기한 지남, 거래 끝) 그 사이 다른 물음으로 바뀌었다 (DR-102). 아무것도 전해지지 않았다. */
  "MARKET_QUESTION_CLOSED",
  "MARKET_PHOTO_INVALID",
  /** 사진 0장인 매물 초안은 올릴 수 없다 (DR-89). 확인 토큰은 쓰이지 않는다: 사진을 넣고 같은 카드의 "올려 줘"를 다시 누른다. */
  "MARKET_PHOTO_REQUIRED",
  "CHAT_PHOTO_INVALID",
  "CHAT_PHOTO_TOO_LARGE",
  "CHAT_PHOTO_LIMIT",
  "CHAIN_PAUSED",
  "CHAIN_NOT_ENROLLED",
  "CHAIN_DUPLICATE_ERRAND",
  "CHAIN_KYC",
  "CHAIN_INSUFFICIENT_FUNDS",
  "POUCHI_USER_CANCELLED",
  "POUCHI_TIMEOUT",
  "POUCHI_BUSY",
  "POUCHI_SPONSORSHIP_EXHAUSTED",
  "POUCHI_SUBMISSION_FAILED",
  "CONSENT_INVALID",
  "CONSENT_EXPIRED",
  "CONSENT_USED",
  "QUOTE_CHANGED",
  "SERVICE_UNAVAILABLE",
  "OFFER_SOLD_OUT",
  "OFFER_NOT_FOUND",
  "CALL_NUMBER_NOT_ALLOWED",
  "CALL_DAILY_CAP",
  "CALL_COOLDOWN",
  "CALL_NO_ANSWER",
  "CALL_IVR_STUCK",
  "ACCOUNT_HAS_RUNNING_ERRAND",
  "VALIDATION",
  "AUTH_REQUIRED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CALL_OUTSIDE_HOURS",
  "CALL_HOLD_TIMEOUT",
  "CALL_DECLINED_AI",
  "CONNECTION_EXPIRED",
  "TOO_MANY_RECIPIENTS",
  "INTERNAL",
]);
export type AppErrorCode = z.infer<typeof AppErrorCode>;

/** 에러 필터가 코드로 상태를 고른다 (errors.md "HTTP 상태"). 그 밖 모든 코드는 409 (업무 거절). */
export function httpStatusFor(code: AppErrorCode): number {
  switch (code) {
    case "VALIDATION":
      return 400;
    case "AUTH_REQUIRED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "INTERNAL":
      return 500;
    default:
      return 409;
  }
}
