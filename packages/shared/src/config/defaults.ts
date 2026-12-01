import { wonToAokrw } from "../money";
import { WINDOW_SEC } from "../time";

/** 한도 기본값 (docs/wiki/tech/money/wallet-and-limits.md "기본값", Claude 제안. 시안이 바뀌면 시안을 따른다). */
export const DEFAULT_PER_TX_LIMIT_AOKRW: bigint = wonToAokrw(50_000n);
export const DEFAULT_SERVICE_WINDOW_SEC: number = WINDOW_SEC.week;

/** 서비스별 기간 한도 기본값. 구독은 상품 1회 금액이라 기본값이 없다. */
export const DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW: Readonly<
  Record<"order-mock" | "reservation-mock" | "transport-mock", bigint>
> = {
  "order-mock": wonToAokrw(100_000n),
  "reservation-mock": wonToAokrw(150_000n),
  "transport-mock": wonToAokrw(200_000n),
};

/** 전화를 거는 시간대 (KST 시). 9시 이상 21시 미만. CALL_OUTSIDE_HOURS (money/errors.md). */
export const CALL_HOURS_KST = { startHour: 9, endHour: 21 } as const;
