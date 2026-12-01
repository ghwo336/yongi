import { z } from "zod";
import { CardButtonSchema, ConfirmCardSchema } from "../api/card";
import { ErrandViewSchema, LiveCardViewSchema, SuggestionViewSchema } from "../api/views";
import { AppErrorCode } from "../errors/codes";

/**
 * SSE로 앱에 가는 대화 사건. 저장하는 사건(token, done 빼고 전부)에는 eventId가 있다:
 * SSE 프레임의 `id:` 줄, 기록의 ChatHistoryItem.eventId. 값은 chat_messages.id (UUID v7, 시간순). 앱은 eventId로 멱등.
 */
const tokenEvent = z.object({ type: z.literal("token"), text: z.string() });
const errandEvent = z.object({ type: z.literal("errand"), errand: ErrandViewSchema });
const confirmCardEvent = z.object({ type: z.literal("confirm_card"), card: ConfirmCardSchema });
const liveCardEvent = z.object({ type: z.literal("live_card"), live: LiveCardViewSchema });
const suggestionEvent = z.object({ type: z.literal("suggestion"), suggestion: SuggestionViewSchema });
const blockedEvent = z.object({
  type: z.literal("blocked"),
  errandId: z.string().min(1),
  serviceId: z.string().min(1).optional(),
  code: AppErrorCode,
  card: ConfirmCardSchema,
});
const resultEvent = z.object({
  type: z.literal("result"),
  errandId: z.string().min(1),
  text: z.string(),
  receipt: z.boolean(),
});
const sayEvent = z.object({
  type: z.literal("say"),
  messageId: z.string().min(1),
  text: z.string(),
  errandId: z.string().min(1).optional(),
});
const ratingEvent = z.object({
  type: z.literal("rating"),
  errandId: z.string().min(1),
  say: z.string(),
  options: z.array(CardButtonSchema),
});
/** 이 답을 저장한 say의 eventId. */
const doneEvent = z.object({ type: z.literal("done"), messageId: z.string().min(1) });

export const ChatEventSchema = z.discriminatedUnion("type", [
  tokenEvent,
  errandEvent,
  confirmCardEvent,
  liveCardEvent,
  suggestionEvent,
  blockedEvent,
  resultEvent,
  sayEvent,
  ratingEvent,
  doneEvent,
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

/** 저장하는 사건만 (token, done 뺀 것). GET /chat/stream은 이것만 싣는다 (api.md). token, done은 POST /chat/messages 응답에만 온다. */
export const StoredChatEventSchema = z.discriminatedUnion("type", [
  errandEvent,
  confirmCardEvent,
  liveCardEvent,
  suggestionEvent,
  blockedEvent,
  resultEvent,
  sayEvent,
  ratingEvent,
]);
export type StoredChatEvent = z.infer<typeof StoredChatEventSchema>;

/** 내 말풍선. 앱이 먼저 그린 말풍선과 clientMessageId로 맞춘다. */
export const UserMessageSchema = z.object({
  type: z.literal("user"),
  text: z.string(),
  clientMessageId: z.string().min(1).optional(),
  via: z.literal("interject").optional(),
});
export type UserMessage = z.infer<typeof UserMessageSchema>;

/** GET /chat/history의 messages[] 원소. 사용자 말과 저장된 사건만 (token, done은 없다). */
export const ChatHistoryItemSchema = z.object({
  eventId: z.string().min(1),
  atMs: z.number().int().nonnegative(),
  event: z.discriminatedUnion("type", [
    errandEvent,
    confirmCardEvent,
    liveCardEvent,
    suggestionEvent,
    blockedEvent,
    resultEvent,
    sayEvent,
    ratingEvent,
    UserMessageSchema,
  ]),
});
export type ChatHistoryItem = z.infer<typeof ChatHistoryItemSchema>;
