import { z } from "zod";
import { FactLineSchema } from "../domain/fact-line";
import { ICON_NAMES } from "../domain/icons";
import { SignInstructionSchema } from "../events/sign";
import { Hex32Schema } from "../hex";
import { MarketCardPartSchema, MarketFoldSchema, MarketItemKeySchema } from "./market";

export const IconNameSchema = z.enum(ICON_NAMES);

export const CardNoteSchema = z.object({
  /** lock = 나만 보는 값 (중고 한계 가격). */
  icon: z.enum(["shield", "info", "phone", "bell", "lock"]),
  text: z.string(),
  /** true만 방패 (체인이 실제로 막는 것에만, CLAUDE.md 11). */
  chain: z.boolean(),
});
export type CardNote = z.infer<typeof CardNoteSchema>;

/** 카드가 여는 앱 안 목적지. 이 밖의 값은 앱이 무시한다. */
export const AppRouteSchema = z.enum([
  "verify-identity",
  "me/topup",
  "errands/[id]",
  "grant/[serviceId]",
  "perms/[serviceId]",
  "market/dispute/[id]",
  /** 판매자 거래 날 카드의 "못 만났어" 시트 (Y-40, 다시 잡기 또는 거래 접기) */
  "market/not-met/[id]",
  "me/market",
]);
export type AppRoute = z.infer<typeof AppRouteSchema>;

/** 카드 버튼이 하는 일. 서버가 정하고, 앱은 그대로 실행한다. */
export const CardActionSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("confirm") }),
  z.object({ do: z.literal("decline") }),
  // 쓰기 확인 카드(write_card)의 버튼. 돈 확인(confirm)과 다른 길이다: POST /writes/:writeId/confirm, /decline
  z.object({ do: z.literal("write_confirm") }),
  z.object({ do: z.literal("write_decline"), reason: z.literal("edit").optional() }),
  z.object({ do: z.literal("focus") }),
  z.object({ do: z.literal("send"), text: z.string() }),
  z.object({ do: z.literal("open"), to: AppRouteSchema, id: z.string().optional() }),
  z.object({ do: z.literal("accept") }),
  z.object({ do: z.literal("dismiss") }),
  z.object({ do: z.literal("hangup") }),
  z.object({ do: z.literal("handoff") }),
  z.object({ do: z.literal("dial"), number: z.string() }),
  // questionId: 통화 중 물음처럼 같은 심부름에 물음이 여럿일 때, 사용자가 본 그 물음에만 답하게 묶는다 (선택)
  z.object({ do: z.literal("answer"), optionId: z.string(), questionId: z.string().min(1).optional() }),
  // level read_write: "권한 더 주기" (증분 동의, calendar.events만 더 요청). 없으면 읽기 연결, 다시 연결
  z.object({ do: z.literal("connect"), serviceId: z.string(), level: z.enum(["read", "read_write"]).optional() }),
  // seatClass: 열차 세부 시트에서 고른 좌석 등급 (없으면 서버가 가장 싼 자리). 값은 시트가 서버 글에서 그대로 받은 것
  // slot: 식당 세부 시트에서 고른 시간대 (연결이 준 시간대 id, 없으면 후보가 가진 시각). 서버가 고르는 때 그 시간대의 자리를 다시 읽는다
  z.object({ do: z.literal("pick"), optionId: z.string(), text: z.string(), seatClass: z.string().min(1).max(20).optional(), slot: z.string().min(1).max(20).optional() }),
  z.object({ do: z.literal("rate"), face: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  z.object({
    do: z.literal("market"),
    op: z.enum(["photos", "handed", "received", "not_received", "withdraw", "rate"]),
    dealId: z.string().optional(),
    listingId: z.string().optional(),
    wantId: z.string().optional(),
    stars: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
  }),
  z.object({ do: z.literal("resume") }),
  z.object({ do: z.literal("unpause") }),
  // subscriptionId가 있으면 구독 그만두기 카드: POST /subscriptions/:id/cancel (심부름 취소 경로가 아니다)
  z.object({ do: z.literal("cancel"), subscriptionId: z.string().min(1).optional() }),
]);
export type CardAction = z.infer<typeof CardActionSchema>;

export const CardButtonSchema = z.object({ label: z.string(), action: CardActionSchema });
export type CardButton = z.infer<typeof CardButtonSchema>;

export const TrainSchema = z.object({
  dep: z.object({ time: z.string(), station: z.string() }),
  arr: z.object({ time: z.string(), station: z.string() }),
  trainType: z.string(),
});
export type Train = z.infer<typeof TrainSchema>;

/**
 * 후보 줄을 누르면 열리는 세부 시트의 글 (ReserveDetail, TrainDetail 보드, DR-63). 서버가 후보의 연결 값으로 지금 다시 읽어 글로 쓴다 (앱은 계산하지 않는다).
 * 시트의 버튼은 후보 줄과 같은 `pick`이다: 시트는 결제하지 않고, 확인 카드가 유일한 입구다.
 * reserve: `button` 하나(시간대를 고르지 않을 때). 연결이 시간대를 알려 주면 `slots`(고르는 시간대마다 `button`, 고른 시간이 `pick.slot`으로 간다)와 `chosen`, `slotsLabel`("금요일 빈 시간"). train: 등급마다 `choices[].button` (고른 등급이 `pick.seatClass`로 간다), `chosen`은 처음 고른 등급.
 */
export const OptionDetailSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("reserve"),
    title: z.string(),
    sub: z.string().optional(),
    rows: z.array(FactLineSchema),
    button: CardButtonSchema,
    /** 시간대 칩 위 글 ("금요일 빈 시간"). 시간대가 없으면 없다 */
    slotsLabel: z.string().optional(),
    /** 고를 수 있는 빈 시간대 (연결이 알려 준 것만). 없으면 `button` 하나 */
    slots: z.array(z.object({ id: z.string().min(1).max(20), label: z.string(), button: CardButtonSchema })).optional(),
    /** 처음 고른 시간대 (`slots[].id`): 후보가 가진 시각, 없으면 첫 시간대 */
    chosen: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal("train"),
    title: z.string(),
    sub: z.string().optional(),
    rows: z.array(FactLineSchema),
    choices: z.array(
      z.object({
        id: z.string().min(1),
        label: z.string(),
        /** 한 장 값 글 ("59,800원") */
        price: z.string(),
        /** 값 아래 작은 글 (남은 자리, 매진). 연결이 모르면 없다 */
        note: z.string().optional(),
        available: z.boolean(),
        button: CardButtonSchema,
      }),
    ),
    chosen: z.string().min(1).optional(),
  }),
  /**
   * 주문 옵션 시트 (OrderDetail 보드, DR-70): 확인 카드의 "옵션 바꾸기"로 열린다. `baseAokrw`는 메뉴 값(수량 곱)이고, 옵션마다 `amountAokrw`(한 번 더해지는 값, 10진 정수 문자열)가 있다.
   * 버튼 글의 합계는 앱이 이 값들을 `bigint`로 더해 보인다 (보여 주는 값일 뿐이다): 돈을 정하는 것은 "담기" 뒤 서버의 새 견적이다. 시트는 결제하지 않는다.
   */
  z.object({
    kind: z.literal("order"),
    title: z.string(),
    sub: z.string().optional(),
    rows: z.array(FactLineSchema),
    baseAokrw: z.string().regex(/^(0|[1-9][0-9]*)$/),
    options: z.array(
      z.object({
        id: z.string().min(1),
        label: z.string(),
        /** 값 글 ("+1,000원") */
        price: z.string(),
        amountAokrw: z.string().regex(/^(0|[1-9][0-9]*)$/),
        /** 지금 카드에 담긴 옵션 */
        checked: z.boolean(),
        available: z.boolean(),
      }),
    ),
  }),
]);
export type OptionDetail = z.infer<typeof OptionDetailSchema>;

/**
 * 확인 카드. 서버가 문장과 금액을 다 써서 보낸다 (앱은 계산하지 않는다).
 * 앱은 variant로 모양을 고르지 않는다 (토큰이 있으면 ConsentCard, 없으면 InfoCard).
 */
export const ConfirmCardSchema = z
  .object({
    errandId: z.string().min(1),
    /** peer: 용이끼리 심부름의 돈 없는 확인 (서명 없음). 돈이 나가는 쪽은 pay. */
    action: z.enum(["pay", "call", "cancel", "limit", "peer", "none"]),
    variant: z.enum(["pay", "call", "limit", "blocked", "result", "suggest"]),
    title: z.string().optional(),
    say: z.string(),
    offer: z
      .object({
        title: z.string(),
        sub: z.string().optional(),
        price: z.string().optional(),
        note: z.string().optional(),
        icon: IconNameSchema,
      })
      .optional(),
    train: TrainSchema.optional(),
    lines: z.array(FactLineSchema),
    shareable: z.array(z.object({ key: z.string(), label: z.string(), on: z.boolean() })).optional(),
    notes: z.array(CardNoteSchema),
    primary: CardButtonSchema.optional(),
    secondary: CardButtonSchema.optional(),
    order: z.enum(["primary-first", "secondary-first"]).optional(),
    options: z
      .array(
        z.object({
          id: z.string(),
          icon: IconNameSchema.optional(),
          title: z.string().optional(),
          sub: z.string().optional(),
          strong: z.string().optional(),
          train: TrainSchema.optional(),
          button: CardButtonSchema,
        }),
      )
      .optional(),
    mockNote: z.string().optional(),
    /** 주문 확인 카드(pay)에서만 (DR-70): 글자 버튼. 누르면 OrderDetail 시트(`GET /errands/:id/order-options`), 담으면 같은 카드의 값이 바뀐다. */
    editOptions: z.object({ label: z.string() }).optional(),
    /** 주문 확인 카드(pay)에서만 (DR-101): 그 메뉴에 고를 옵션이 있는지. 거짓이면 앱은 "옵션 바꾸기"를 숨긴다. 없으면(옛 카드) 있는 것으로 본다. */
    hasOptions: z.boolean().optional(),
    market: MarketCardPartSchema.optional(),
    /** 중고 카드 접기 (DR-98): 물건 키와 접힌 줄 글. 중고 카드에만, 둘 다 옛 앱 호환으로 선택. 접힌 줄 제목은 `market.title`이 쓰인다 */
    itemKey: MarketItemKeySchema.optional(),
    fold: MarketFoldSchema.optional(),
    /**
     * 취소 시트(action cancel)에서만: 환불 기한이 지나 돌려받는 돈이 없는 모양 (CancelLate, DR-41). 참이면 `title`은 시트 제목, `say`는 그 아래 설명 글,
     * `lines`는 못 돌려받는 돈 줄이다 (용이 칩과 환불 방패 글은 없다). 금액은 서버가 견적에서 써 보낸다. 그래도 취소는 같은 취소 길(확인 토큰)로만 간다.
     */
    noRefund: z.boolean().optional(),
    /** action이 none이 아닐 때만. */
    consentToken: z.string().min(1).optional(),
    expiresAtMs: z.number().int().nonnegative().optional(),
  })
  .refine((c) => c.action !== "none" || (c.consentToken === undefined && c.expiresAtMs === undefined), {
    message: "action이 none인 카드에는 확인 토큰이 없다",
    path: ["consentToken"],
  });
export type ConfirmCard = z.infer<typeof ConfirmCardSchema>;

/** 서명 창 뒤 화면(PouchiSign)의 요약 줄과 함께 가는 서명 지시. */
export const SignStepSchema = z.object({ sign: SignInstructionSchema, summary: z.array(FactLineSchema) });
export type SignStep = z.infer<typeof SignStepSchema>;

/** 모든 complete 경로의 body는 `{ result: SignResult }`. 해시는 증거가 아니라 찾는 길일 뿐이다 (payment-flow.md). */
export const SignResultSchema = z.object({
  resultHandle: z.string().optional(),
  txHash: Hex32Schema.optional(),
});
export type SignResult = z.infer<typeof SignResultSchema>;
export const SignResultBodySchema = z.object({ result: SignResultSchema });

/** "내 지갑 0x9c2e…41ab"처럼 다 만든 글. 표시 글은 서버가 만든다. */
export const ReceiptSchema = z.object({
  kind: z.enum(["pay", "refund"]),
  amount: z.string(),
  title: z.string(),
  proofs: z.array(z.string()),
  fromText: z.string(),
  toText: z.string(),
  atText: z.string(),
  txHashShort: z.string(),
  explorerUrl: z.string(),
});
export type Receipt = z.infer<typeof ReceiptSchema>;
