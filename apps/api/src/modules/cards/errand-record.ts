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
  expiresAtMs: z.number().int().nonnegative().optional(),
  /** 연결의 견적 다시 확인용 (payment-flow.md 3.2): 연결 안 상품 id와 고른 값. 연결이 만든 값을 그대로 옮겨 적는다. */
  offerRef: z.string().min(1).optional(),
  /** 검색 결과의 후보 id (연결의 `search`, `getOffer`가 준 값). `offerRef`는 연결 견적이 준 값이라 둘이 다를 수 있다 (구독, 열차). */
  searchOfferRef: z.string().min(1).optional(),
  quoteParams: z.record(z.string(), z.unknown()).optional(),
  /** 서명 창 요약 줄 글 ("강남 화로 (예약 서비스)", "보증금"). 없으면 서비스 이름과 제목을 쓴다. */
  payeeLabel: z.string().min(1).optional(),
  what: z.string().min(1).optional(),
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
  /** 파우치 서명 요청 id (길 NA). confirm이 남기고 complete의 판정이 이 요청을 본다. */
  signRequestId?: string | null;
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
