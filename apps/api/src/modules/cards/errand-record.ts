import type { ErrandKind, ErrandStatus, IconName } from "@yongi/shared";
import { z } from "zod";

/**
 * 심부름 행의 견적 칸(`errands.quote_json`)에 저장하는 모양. 금액은 aokrw 10진 문자열 (JSON에 bigint를 넣지 않는다).
 * 카드의 금액과 받는 곳은 이 견적과 서비스 등록 값에서만 온다. LLM 글은 들어오지 않는다.
 * (연결의 `Quote`를 서버가 이 모양으로 옮겨 적는다. 연결 구현이 생기는 단계 2에서 맞춘다.)
 */
export const StoredQuoteSchema = z.object({
  /** 내역과 카드에 쓰는 제목 ("점심, 김밥 외 1개"). 연결이 준다. */
  title: z.string().min(1),
  sub: z.string().optional(),
  /** 서비스 표시 이름 ("주문 서비스", "강남 화로"). */
  serviceName: z.string().min(1),
  amountAokrw: z.string().regex(/^[0-9]+$/),
  quoteHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  /** 고른 후보 (연결 안에서 유일). "늘 먹던 거"로 다시 찾을 때 `RecentErrand.offerRef`가 된다. 카드의 확인 해시에는 들어가지 않는다. */
  offerRef: z.string().min(1).optional(),
  expiresAtMs: z.number().int().nonnegative().optional(),
  lines: z.array(
    z.object({ label: z.string(), qty: z.number().int().positive(), unitAokrw: z.string().regex(/^[0-9]+$/), amountAokrw: z.string().regex(/^[0-9]+$/) }),
  ),
});
export type StoredQuote = z.infer<typeof StoredQuoteSchema>;

/** cards가 읽는 심부름 (errands 모듈의 행을 그대로 받는다). */
export type ErrandRecord = {
  id: string;
  userId: string;
  kind: ErrandKind;
  status: ErrandStatus;
  substep: string | null;
  serviceId: string | null;
  amountAokrw: bigint | null;
  quote: unknown;
  errorCode: string | null;
  createdAtMs: number;
};

export const KIND_ICON: Record<ErrandKind, IconName> = {
  order: "order",
  reservation: "reserve",
  subscription_charge: "subscribe",
  train: "train",
  call_shop: "phone",
  call_refund: "phone",
  sell: "tag",
  buy: "tag",
};
