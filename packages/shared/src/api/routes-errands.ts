import { z } from "zod";
import { CallStatus, ServiceId } from "../domain/status";
import { AppErrorCode } from "../errors/codes";
import { ChatEventSchema, ChatHistoryItemSchema, StoredChatEventSchema } from "../events/chat";
import { AokrwStringSchema } from "../money";
import { CHAT_PHOTO_MAX_PER_MESSAGE, ChatPhotoUploadSchema, ChatPhotoUrlSchema } from "./chat-photos";
import { ConfirmCardSchema, OptionDetailSchema, ReceiptSchema, SignResultBodySchema, SignStepSchema } from "./card";
import { IdParamsSchema, json, noContent, sse } from "./route";
import type { RouteDef } from "./route";
import {
  ErrandViewSchema,
  PermsPrepareResultSchema,
  PermsViewSchema,
  ServicePermSchema,
  SubscriptionViewSchema,
  SuggestionViewSchema,
  TranscriptLineSchema,
} from "./views";

/** 사용자 API: 대화, 심부름, 확인, 권한, 통화, 제안 (api.md 사용자 API 표 가운데). */
export const ChatMessageBodySchema = z
  .object({
    /** 글은 사진이 있으면 비어도 된다 (사진만 보내기). 사진이 없으면 한 글자 이상. */
    text: z.string(),
    clientMessageId: z.string().min(1),
    contextErrandId: z.string().min(1).optional(),
    /** 상대 물음(`peer_question`의 questionId)에 하는 답이다 (DR-102). 서버가 내 거래의 열린 물음인지 보고, 맞으면 걸러서 상대에게 전한다. 닫혔거나 바뀌었으면 MARKET_QUESTION_CLOSED. 모델은 이 말을 보지 않는다. */
    replyTo: z.string().min(1).max(80).optional(),
    /** 먼저 올린 사진 (`POST /chat/photos`의 photoId). 내 사진이고 아직 어떤 말에도 안 붙은 것만 (1~4장). 같은 clientMessageId로 다시 보내면 첫 결과 그대로 (멱등). */
    photoIds: z.array(z.string().uuid()).min(1).max(CHAT_PHOTO_MAX_PER_MESSAGE).optional(),
  })
  .refine((b) => b.text.length > 0 || b.photoIds !== undefined, { message: "글이나 사진이 있어야 한다", path: ["text"] })
  .refine((b) => b.photoIds === undefined || new Set(b.photoIds).size === b.photoIds.length, { message: "같은 사진이 두 번 있다", path: ["photoIds"] });

/**
 * 기록의 원소를 하나씩 읽는다: 아는 모양이 아닌 원소(새 사건 종류를 모르는 앱)는 그 원소만 버리고 나머지를 읽는다 (한 원소 때문에 기록 전체가 실패하지 않게).
 * 이미 배포된 옛 앱은 이 스키마가 아니라서 새 사건에 대해서는 고칠 수 없다 (서버와 앱을 같이 배포한다).
 */
const TolerantHistoryItems = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const parsed = ChatHistoryItemSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }),
);

export const ChatHistoryQuerySchema = z.object({
  /** 위로 넘길 때 더 오래된 것. */
  cursor: z.string().min(1).optional(),
  /** 그 eventId 뒤의 것을 오래된 순서로 (끊긴 뒤 메우기). */
  since: z.string().min(1).optional(),
});

/** 탭 ↔ 상태: running = planning, awaiting_confirm, running, waiting_external, needs_info / done = done / failed = failed, blocked (cancelled는 전체에만). */
export const ErrandTabSchema = z.enum(["all", "running", "done", "failed"]);
export const ErrandsQuerySchema = z.object({ tab: ErrandTabSchema.optional(), cursor: z.string().min(1).optional() });

export const OrderOptionsBodySchema = z.object({ optionIds: z.array(z.string().min(1).max(80)).max(10) });

export const ConfirmBodySchema = z.object({
  consentToken: z.string().min(1),
  /** 환불 전화: 말해도 되는 정보 키 (ConfirmCard.shareable[].key). */
  shared: z.array(z.string()).optional(),
  /** 매물 초안 "올려 줘": 카드에서 올린 사진 id (`POST /market/photos`). 서버가 초안의 사진에 더한다. 합쳐서 0장이면 `MARKET_PHOTO_REQUIRED` (토큰은 쓰이지 않는다, DR-89). */
  photoIds: z.array(z.string().min(1)).max(10).optional(),
});

/** 결제와 전화의 유일한 입구의 응답. blocked는 항상 card를 같이 준다 (스트림을 기다리지 않는다). */
export const ConfirmResponseSchema = z.discriminatedUnion("next", [
  z.object({ next: z.literal("sign"), step: SignStepSchema }),
  /** 처음 쓰는 서비스라 한도부터 (Grant 시트). */
  z.object({ next: z.literal("grant"), serviceId: z.string().min(1) }),
  z.object({ next: z.literal("call_started"), callRef: z.string().min(1) }),
  /** 시간대 밖이라 정한 시각에 건다. */
  z.object({ next: z.literal("call_scheduled"), atMs: z.number().int().nonnegative() }),
  z.object({
    next: z.literal("blocked"),
    code: AppErrorCode,
    serviceId: z.string().min(1).optional(),
    card: ConfirmCardSchema,
  }),
  /** 만료, 가격 바뀜. */
  z.object({ next: z.literal("new_card"), card: ConfirmCardSchema }),
  /** 돈 없는 확인 (action 'peer'). */
  z.object({ next: z.literal("done") }),
]);
export type ConfirmResponse = z.infer<typeof ConfirmResponseSchema>;

/** 영수증 판정. 서명이 둘인 일(한도 올리고 결제)은 첫 판정 뒤 다음 step을 준다. */
export const ConfirmCompleteResponseSchema = z.union([
  z.object({ errand: ErrandViewSchema }),
  z.object({ next: z.literal("sign"), step: SignStepSchema }),
]);

export const AnswerBodySchema = z.union([
  // seatClass: 열차 후보를 세부 시트에서 등급까지 골랐을 때만 (그 등급의 자리와 값을 고르는 때 다시 읽는다)
  // slot: 식당 후보를 세부 시트에서 시간대까지 골랐을 때만 (그 시간대의 자리를 고르는 때 다시 읽는다)
  z.object({ optionId: z.string().min(1), questionId: z.string().min(1).optional(), seatClass: z.string().min(1).max(20).optional(), slot: z.string().min(1).max(20).optional() }),
  z.object({ text: z.string().min(1) }),
]);

/** ServiceId 열거형만 받는다: global, pause 같은 고정 경로 이름이 :serviceId에 걸리지 않게 한다. */
const ServiceParamsSchema = z.object({ serviceId: ServiceId });
const CallRefParamsSchema = z.object({ callRef: z.string().min(1) });
const OptionParamsSchema = z.object({ id: z.string().min(1), optionId: z.string().min(1) });
const errandOut = json(z.object({ errand: ErrandViewSchema }));

export const PermsPrepareBodySchema = z.object({
  enabled: z.boolean().optional(),
  perTxCap: AokrwStringSchema.optional(),
  periodLimit: AokrwStringSchema.optional(),
  /** 세는 기간 (초). 체인 인자는 uint64지만 1년(31,536,000초)을 넘는 값은 받지 않는다 (너무 크면 인코딩이 실패해 500이 됐다) */
  windowSec: z.number().int().nonnegative().max(31_536_000).optional(),
  expiresAtMs: z.number().int().nonnegative().optional(),
});

const ChatStopParamsSchema = z.object({ clientMessageId: z.string().min(1).max(128) });
/** `giveUp=1`: 앱이 60초 기다리다 포기한 것이지 사람이 멈춘 것이 아니다. 쓰던 답은 끊지만 이 말을 멈춘 말로 기억하지 않는다 (사람이 같은 clientMessageId로 다시 보내면 다시 답한다) */
const ChatStopQuerySchema = z.object({ giveUp: z.literal("1").optional() });

const PausedOut = json(z.object({ paused: PermsViewSchema.shape.paused }));

export const ERRAND_ROUTES = {
  chatMessages: {
    server: "api", method: "POST", path: "/chat/messages", auth: "session",
    body: ChatMessageBodySchema, response: sse(ChatEventSchema),
  },
  /**
   * 멈추기 (DR-90). 그 말의 답을 쓰는 중이면 글 쓰기와 다음 모델 호출을 멈추고 그 응답을 `done { stopped: true }`로 끝낸다 (쓰던 글은 저장하지 않는다).
   * 이미 시작한 도구는 끝까지 하고 이미 띄운 카드는 남는다. 결제, 전화, 쓰기는 확인 카드의 토큰이 있는 따로 온 요청이라 이 요청이 취소하거나 되돌리지 않는다.
   * `?giveUp=1`은 앱이 60초 기다리다 포기했을 때: 답은 끊지만 멈춘 말로 기억하지 않아 같은 키로 다시 보내면 다시 답한다.
   * 답이 없거나 이미 끝났어도 204 (멱등). 남의 말이어도 204로 아무 일도 없다 (사용자마다 따로 센다).
   */
  chatStop: { server: "api", method: "POST", path: "/chat/messages/:clientMessageId/stop", auth: "session", params: ChatStopParamsSchema, query: ChatStopQuerySchema, response: noContent },
  /** 앱이 켜져 있는 동안 한 줄. 프레임의 id: 줄 = eventId. Last-Event-ID 헤더로 이어 받는다. */
  chatStream: { server: "api", method: "GET", path: "/chat/stream", auth: "session", response: sse(StoredChatEventSchema) },
  /** multipart `file` (jpeg만, 5MB 이하). 서버가 긴 변 1600으로 다시 인코딩하고 위치 정보를 포함한 메타데이터를 모두 지운다. CHAT_PHOTO_INVALID, CHAT_PHOTO_TOO_LARGE, CHAT_PHOTO_LIMIT (시간당 30장, 하루 100장). */
  chatPhotos: { server: "api", method: "POST", path: "/chat/photos", auth: "session", multipart: true, response: json(ChatPhotoUploadSchema) },
  /** 새 서명 주소 (10분). 내 사진이 아니거나 보관 기간이 지났으면 NOT_FOUND. */
  chatPhotoGet: { server: "api", method: "GET", path: "/chat/photos/:id", auth: "session", params: IdParamsSchema, response: json(ChatPhotoUrlSchema) },
  chatHistory: {
    server: "api", method: "GET", path: "/chat/history", auth: "session",
    query: ChatHistoryQuerySchema,
    response: json(z.object({ messages: TolerantHistoryItems, nextCursor: z.string().min(1).optional() })),
  },
  errandsList: {
    server: "api", method: "GET", path: "/errands", auth: "session",
    query: ErrandsQuerySchema,
    response: json(z.object({ errands: z.array(ErrandViewSchema), nextCursor: z.string().min(1).optional() })),
  },
  errandsStats: { server: "api", method: "GET", path: "/errands/stats", auth: "session", response: json(z.object({ doneCount: z.number().int().nonnegative() })) },
  errandsGet: {
    server: "api", method: "GET", path: "/errands/:id", auth: "session", params: IdParamsSchema,
    response: json(
      z.object({
        errand: ErrandViewSchema,
        receipt: ReceiptSchema.optional(),
        refundReceipt: ReceiptSchema.optional(),
        call: z.object({ transcript: z.array(TranscriptLineSchema) }).optional(),
        cancellable: z.boolean(),
      }),
    ),
  },
  errandsConfirm: {
    server: "api", method: "POST", path: "/errands/:id/confirm", auth: "session", params: IdParamsSchema,
    body: ConfirmBodySchema, response: json(ConfirmResponseSchema),
  },
  errandsConfirmComplete: {
    server: "api", method: "POST", path: "/errands/:id/confirm/complete", auth: "session", params: IdParamsSchema,
    body: SignResultBodySchema, response: json(ConfirmCompleteResponseSchema),
  },
  errandsDecline: { server: "api", method: "POST", path: "/errands/:id/decline", auth: "session", params: IdParamsSchema, response: errandOut },
  errandsCancelPrepare: {
    server: "api", method: "POST", path: "/errands/:id/cancel/prepare", auth: "session", params: IdParamsSchema,
    response: json(z.object({ card: ConfirmCardSchema })),
  },
  errandsCancel: {
    server: "api", method: "POST", path: "/errands/:id/cancel", auth: "session", params: IdParamsSchema,
    body: z.object({ consentToken: z.string().min(1) }), response: errandOut,
  },
  /** 구독 그만두기 확인 카드 (action cancel, 구독을 시작한 심부름에 묶인 확인 토큰). 카드에는 구독 이름과 다음 회차만 있다. */
  subscriptionsCancelPrepare: {
    server: "api", method: "POST", path: "/subscriptions/:id/cancel/prepare", auth: "session", params: IdParamsSchema,
    response: json(z.object({ card: ConfirmCardSchema })),
  },
  /** 카드의 확인 토큰을 내야 그만둔다. 두 번 불러도 같은 결과. */
  subscriptionsCancel: {
    server: "api", method: "POST", path: "/subscriptions/:id/cancel", auth: "session", params: IdParamsSchema,
    body: z.object({ consentToken: z.string().min(1) }), response: json(SubscriptionViewSchema),
  },
  errandsRate: {
    server: "api", method: "POST", path: "/errands/:id/rate", auth: "session", params: IdParamsSchema,
    body: z.object({ face: z.union([z.literal(1), z.literal(2), z.literal(3)]) }), response: noContent,
  },
  errandsResume: {
    server: "api", method: "POST", path: "/errands/:id/resume", auth: "session", params: IdParamsSchema,
    response: json(z.object({ next: z.literal("new_card"), card: ConfirmCardSchema })),
  },
  errandsAnswer: {
    server: "api", method: "POST", path: "/errands/:id/answer", auth: "session", params: IdParamsSchema,
    body: AnswerBodySchema, response: errandOut,
  },
  /** 후보 줄의 세부 시트 글 (DR-63): 아직 고를 수 있는 후보 카드의 후보만. 읽기만 하고 돈과 상태는 건드리지 않는다. */
  errandsOptionDetail: {
    server: "api", method: "GET", path: "/errands/:id/options/:optionId", auth: "session", params: OptionParamsSchema,
    response: json(OptionDetailSchema),
  },
  /** 주문 옵션 시트 글 (DR-70): 확인을 기다리는 주문 카드만. 읽기만 한다. */
  errandsOrderOptions: {
    server: "api", method: "GET", path: "/errands/:id/order-options", auth: "session", params: IdParamsSchema,
    response: json(OptionDetailSchema),
  },
  /** 옵션을 바꿔 담는다 (DR-70): 서버가 새 견적을 받아 같은 카드의 값과 확인 토큰을 새로 낸다 (옛 토큰은 죽는다). 돈은 나가지 않는다. */
  errandsOrderOptionsSet: {
    server: "api", method: "POST", path: "/errands/:id/order-options", auth: "session", params: IdParamsSchema,
    body: OrderOptionsBodySchema, response: json(z.object({ card: ConfirmCardSchema })),
  },
  permsGet: { server: "api", method: "GET", path: "/perms/:serviceId", auth: "session", params: ServiceParamsSchema, response: json(ServicePermSchema) },
  permsList: { server: "api", method: "GET", path: "/perms", auth: "session", response: json(PermsViewSchema) },
  permsPrepare: {
    server: "api", method: "POST", path: "/perms/:serviceId/prepare", auth: "session", params: ServiceParamsSchema,
    body: PermsPrepareBodySchema, response: json(PermsPrepareResultSchema),
  },
  permsComplete: {
    server: "api", method: "POST", path: "/perms/:serviceId/complete", auth: "session", params: ServiceParamsSchema,
    body: SignResultBodySchema, response: json(z.object({ perm: ServicePermSchema })),
  },
  permsGlobalPrepare: {
    server: "api", method: "POST", path: "/perms/global/prepare", auth: "session",
    body: z.object({ perTxLimit: AokrwStringSchema }), response: json(SignStepSchema),
  },
  permsGlobalComplete: {
    server: "api", method: "POST", path: "/perms/global/complete", auth: "session",
    body: SignResultBodySchema, response: json(z.object({ global: PermsViewSchema.shape.global })),
  },
  /** 멈춤: 서버 멈춤을 즉시 켜고 서명을 돌려준다. 깨우기: 서명만 (서버 멈춤은 complete 뒤 해제). */
  permsPausePrepare: {
    server: "api", method: "POST", path: "/perms/pause/prepare", auth: "session",
    body: z.object({ paused: z.boolean() }), response: json(SignStepSchema),
  },
  permsPauseComplete: { server: "api", method: "POST", path: "/perms/pause/complete", auth: "session", body: SignResultBodySchema, response: PausedOut },
  /** 서버만 걸린 멈춤을 서명 없이 푼다. 체인 멈춤이 걸려 있으면 거절. */
  permsPauseCancel: { server: "api", method: "POST", path: "/perms/pause/cancel", auth: "session", response: PausedOut },
  callsInterject: {
    server: "api", method: "POST", path: "/calls/:callRef/interject", auth: "session", params: CallRefParamsSchema,
    body: z.object({ text: z.string().min(1), clientMessageId: z.string().min(1) }), response: noContent,
  },
  callsHangup: { server: "api", method: "POST", path: "/calls/:callRef/hangup", auth: "session", params: CallRefParamsSchema, response: noContent },
  callsHandoff: {
    server: "api", method: "POST", path: "/calls/:callRef/handoff", auth: "session", params: CallRefParamsSchema,
    response: json(z.object({ status: CallStatus })),
  },
  suggestionsList: { server: "api", method: "GET", path: "/suggestions", auth: "session", response: json(z.object({ suggestions: z.array(SuggestionViewSchema) })) },
  suggestionsAccept: { server: "api", method: "POST", path: "/suggestions/:id/accept", auth: "session", params: IdParamsSchema, response: errandOut },
  suggestionsDismiss: { server: "api", method: "POST", path: "/suggestions/:id/dismiss", auth: "session", params: IdParamsSchema, response: noContent },
} as const satisfies Record<string, RouteDef>;
