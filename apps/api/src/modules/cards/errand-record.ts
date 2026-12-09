import type { ErrandKind, ErrandStatus, IconName } from "@yongi/shared";
import { z } from "zod";

/** 구독 계획 (구독 시작 카드가 묶는 값). 금액은 aokrw 10진 문자열. */
export const SubscriptionPlanSchema = z.object({
  /** 연결의 상품 id (검색 offerRef). */
  productId: z.string().min(1),
  /** 구독 이름 ("커피"): "{이름} 구독". */
  label: z.string().min(1),
  /** 상품 이름 ("아메리카노"). */
  productName: z.string().min(1),
  amountAokrw: z.string().regex(/^[0-9]+$/),
  periodSec: z.number().int().positive(),
  /** 첫 회차 시각 (이미 지났으면 바로 첫 회차). */
  firstAtMs: z.number().int().positive(),
  /** 회차 수. 없으면 끝나는 날까지. */
  rounds: z.number().int().positive().optional(),
  /** 이 시각 뒤로는 회차를 만들지 않는다. */
  endsAtMs: z.number().int().positive().optional(),
});
export type SubscriptionPlan = z.infer<typeof SubscriptionPlanSchema>;

/** 회차 심부름이 어느 구독의 몇 번째인지 (회차 확인 카드 글의 재료). */
export const SubscriptionRoundSchema = z.object({
  subscriptionId: z.string().min(1),
  round: z.number().int().positive(),
  atMs: z.number().int().positive(),
  nextAtMs: z.number().int().positive().nullable(),
  label: z.string().min(1),
  productName: z.string().min(1),
});
export type SubscriptionRound = z.infer<typeof SubscriptionRoundSchema>;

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
  /**
   * 견적을 다시 부를 때 쓰는 검색 단계의 offerRef. 예약, 열차 연결은 견적이 해시에 묶는 offerRef(`offerRef`)가 검색의 것과 다르다
   * (예약 `r:<가게>:<시각>:<인원>`, 열차 견적 ref): 다시 견적할 때는 이것을, 접수와 해시에는 `offerRef`를 쓴다. 없으면 `offerRef`를 쓴다.
   */
  searchOfferRef: z.string().min(1).optional(),
  quoteParams: z.record(z.string(), z.unknown()).optional(),
  /** 주문 메뉴에 고를 옵션이 있는지 (DR-101). 초안 때 연결의 후보에서 적는다. 없으면(옛 심부름) 있는 것으로 본다. 카드의 hasOptions가 된다 */
  hasOptions: z.boolean().optional(),
  /** 구독 시작 카드의 계획. 있으면 이 심부름은 결제가 아니라 구독 시작 카드(한도 서명)다. */
  subscriptionPlan: SubscriptionPlanSchema.optional(),
  /** 구독 회차 심부름의 소속. */
  subscription: SubscriptionRoundSchema.optional(),
  /** 자리 없음 대안 카드의 시간 글 ("7시", "7시 반"): 원한 시간에 자리가 없어 대안 시간으로 만든 예약 심부름. 있으면 확인 카드가 ReserveNoSeat 모양이다. */
  noSeat: z.object({ wantedHourText: z.string().min(1), altHourText: z.string().min(1) }).optional(),
  /** 환불 기한 (예약: 방문 24시간 전, 연결의 견적 취소 정책). 이 시각 뒤 취소는 환불이 없다. 없으면 기한이 없다. */
  refundDeadlineMs: z.number().int().nonnegative().optional(),
  /** 서명 창 요약 줄 글 ("강남 화로 (예약 서비스)", "보증금"). 없으면 서비스 이름과 제목을 쓴다. */
  payeeLabel: z.string().min(1).optional(),
  what: z.string().min(1).optional(),
  lines: z.array(
    z.object({ label: z.string(), qty: z.number().int().positive(), unitAokrw: z.string().regex(/^[0-9]+$/), amountAokrw: z.string().regex(/^[0-9]+$/) }),
  ),
});
export type StoredQuote = z.infer<typeof StoredQuoteSchema>;

/**
 * 예약 후보를 묻는 심부름(`needs_info`, 후보 카드가 `lastCard`)의 `quote_json`: 후보를 고른 뒤 견적을 받는 데 쓰는 검색 문맥 (agent의 search_services가 적는다).
 * 후보마다 서비스, 검색 후보 id(offerRef), 시각이 있고 인원은 하나다. 후보 카드의 옵션 id가 후보의 `id`다.
 */
export const ReservePickContextSchema = z.object({
  pick: z.object({
    partySize: z.number().int().min(1),
    candidates: z.array(z.object({ id: z.string().min(1), shopName: z.string(), serviceId: z.string().min(1), offerRef: z.string().min(1), startAtMs: z.number().int().positive() })).min(1),
  }),
});

/**
 * 열차 후보를 묻는 심부름(`needs_info`, 열차 후보 카드가 `lastCard`)의 `quote_json`: 열차를 고른 뒤 견적을 받는 데 쓰는 검색 문맥 (agent의 search_services가 적는다).
 * 후보마다 시간표 후보 id(offerRef)가 있고 장수와 나란히 앉기는 하나다. 좌석 등급은 고를 때 연결에서 다시 받아 가장 싼 자리로 정한다. 결제 서비스 id는 서버가 정한다 (모델이 아니다).
 */
export const TrainPickContextSchema = z.object({
  trainPick: z.object({
    seatCount: z.number().int().min(1).max(9),
    together: z.boolean(),
    payServiceId: z.string().min(1),
    candidates: z.array(z.object({ id: z.string().min(1), serviceId: z.string().min(1), title: z.string(), offerRef: z.string().min(1) })).min(1),
  }),
});
export type TrainPickContext = z.infer<typeof TrainPickContextSchema>["trainPick"];

/**
 * 전화 심부름(call_shop, call_refund)의 `errands.quote_json`. 돈이 없어 견적 모양(StoredQuote)이 아니다.
 * 카드에 보이는 값(받는 곳, 물어볼 것)과 통화 계획의 재료다. 번호 원문은 가게 대표번호(번호 목록)만 넣는다. 사용자 번호는 어디에도 없다.
 * `numberId`로 통화 시작 때 번호 목록에서 번호를 다시 찾는다 (이 JSON의 표시용 번호로 걸지 않는다).
 */
export const StoredCallSchema = z.object({
  call: z.object({
    placeRef: z.string().min(1),
    numberId: z.string().min(1),
    /** 가게 이름 ("강남 화로"). 번호 목록의 라벨. */
    label: z.string().min(1),
    /** 가게 대표번호 표시 글 ("02-000-0000"). */
    numberDisplay: z.string().min(1),
    /** 가게는 shop, 고객센터는 support (CallPlan.mode). */
    mode: z.enum(["shop", "support"]),
    purpose: z.string().min(1),
    /**
     * 상담원에게 말해도 되는 것 (카드의 체크 칸). 값은 사용자가 쓴 말이나 프로필에서 온 것만이고 암호화해 둔다(`enc`): 통화가 끝나면 지운다 (privacy.md: 통화 중 동의 정보는 계획 메모리만, 이 구현은 카드와 통화 사이의 짧은 시간만 암호화해 둔다).
     * 카드에는 이름(`label`)만 보이고 값은 보이지 않는다.
     */
    share: z.array(z.object({ key: z.string().min(1), label: z.string().min(1), enc: z.string().min(1) })).optional(),
    /** 사용자가 확인 카드에서 켠 항목 (확인할 때 정해진다). 통화 계획의 `shareable`은 이 키들의 값만이다. */
    chosen: z.array(z.string()).optional(),
    /** 사용자 폰으로 넘기기가 가능한가 (번호 목록의 handoff 번호가 있다). 카드의 "본인 통화" 줄과 진행 카드의 넘기기 띠가 이 값을 따른다. */
    handoff: z.boolean().optional(),
    /** 시간대 밖이라 미뤄 걸 때 정한 시각 (같은 확인이 다시 오면 이 시각을 돌려준다). */
    scheduledAtMs: z.number().int().nonnegative().optional(),
    questions: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })),
  }),
});
export type StoredCall = z.infer<typeof StoredCallSchema>["call"];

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
  /** 이 심부름이 이어주는 심부름 (전화로 자리를 확인한 뒤 보증금 카드를 낼 예약). 없는 쪽이 보통이다. */
  parentId?: string | null;
  /** 파우치 서명 요청 id (길 NA). confirm이 남기고 complete의 판정이 이 요청을 본다. */
  signRequestId?: string | null;
  /** 이 심부름에 만든 서명 요청 id 모두. */
  signRequestIds?: string[];
  /** 마지막으로 낸 확인 카드 (같은 토큰 다시 누름의 첫 결과). */
  lastCard?: unknown;
  /** 마지막으로 바뀐 시각 (접수 중에서 멈췄는지 보려고). */
  updatedAtMs?: number;
  /** 환불 영수증이 있다 (돈이 돌아왔다). 내역 행의 "환불됨" 보조 꼬리표 (DR-33). */
  refunded?: boolean;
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
