import { z } from "zod";
import { CardButtonSchema, ConfirmCardSchema } from "../api/card";
import { CHAT_PHOTO_MAX_PER_MESSAGE, ChatPhotoViewSchema } from "../api/chat-photos";
import { ErrandViewSchema, LiveCardViewSchema, SuggestionViewSchema } from "../api/views";
import { Species } from "../domain/status";
import { AppErrorCode } from "../errors/codes";
import { ConnectCardSchema, WriteCardSchema, WriteResultSchema } from "./write";

/**
 * SSE로 앱에 가는 대화 사건. 저장하는 사건(token, activity, error, done 빼고 전부)에는 eventId가 있다:
 * SSE 프레임의 `id:` 줄, 기록의 ChatHistoryItem.eventId. 값은 chat_messages.id (UUID v7, 시간순). 앱은 eventId로 멱등.
 */
const tokenEvent = z.object({ type: z.literal("token"), text: z.string() });
/**
 * 용이가 지금 하는 일 (DR-90 "일하는 중 보이기", 저장하지 않는다). 앱이 목록에서 글과 아이콘을 고른다 (모델 글은 쓰지 않는다).
 * 모르는 kind는 앱이 `thinking`으로 그린다: 새 kind를 더해도 옛 앱이 깨지지 않게, 앱은 모르는 값을 거절하지 않고 받는다 (`ActivityKindSchema`는 아는 값만, 사건은 `.catch`로 thinking).
 */
export const ACTIVITY_KINDS = ["thinking", "notes", "web", "search", "check", "calendar", "photo"] as const;
export const ActivityKindSchema = z.enum(ACTIVITY_KINDS);
export type ActivityKind = z.infer<typeof ActivityKindSchema>;
const activityEvent = z.object({ type: z.literal("activity"), kind: ActivityKindSchema.catch("thinking") });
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
/**
 * 심부름 전 선택지 질문 (AskCard, DR-38). 질문 글은 바로 앞의 용이 말(say)이고 이 사건은 그 아래 줄들만 낸다.
 * 심부름 id가 없다. 줄을 누르면 `button.action`(`send`)의 글을 내 말로 보낸다.
 */
export const AskOptionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  sub: z.string().optional(),
  button: CardButtonSchema,
});
export type AskOption = z.infer<typeof AskOptionSchema>;
const askCardEvent = z.object({ type: z.literal("ask_card"), options: z.array(AskOptionSchema).min(1) });
/** 쓰기 확인 카드와 그 결과 (일정 만들기, tool-grades.md). 돈 확인 카드와 다른 사건이다. */
const writeCardEvent = z.object({ type: z.literal("write_card"), card: WriteCardSchema });
/** 연결이나 권한이 모자라 하려던 일을 못 한다 ("권한 더 주기"). */
const connectCardEvent = z.object({ type: z.literal("connect_card"), card: ConnectCardSchema });
const writeResultEvent = z.object({ type: z.literal("write_result"), result: WriteResultSchema });
/**
 * 상대 용이가 판매자(나)에게 한 물음 인용 카드 (Y-39, DR-102). 저장하고 모델 기록에서는 뺀다 (상대가 쓴 글이라 용이 말이 아니다).
 * `questionId`는 이 물음을 가리키는 불투명한 값: `POST /chat/messages`의 `replyTo`로 돌려보내면 그 말이 이 물음의 답이 된다.
 * `text`는 300자에서 자른다 (거르기를 거친 글, 그냥 글).
 */
export const PEER_QUESTION_TEXT_MAX_CHARS = 300;
/**
 * 물음의 상태 (DR-105): open 아직 답하지 않았고 열려 있다, answered 내가(어느 기기에서든) 이미 답했다,
 * closed 답 없이 닫혔다 (24시간이 지났거나 거래가 끝났거나 다른 물음으로 바뀌었다). 서버가 정하고, 기록과 이어받기에서 다시 계산해 준다.
 * 저장된 옛 사건에는 없다 (읽을 때 open으로 채우고 서버가 다시 계산한다).
 */
export const PeerQuestionStatusSchema = z.enum(["open", "answered", "closed"]);
export type PeerQuestionStatus = z.infer<typeof PeerQuestionStatusSchema>;
const peerQuestionEvent = z.object({
  type: z.literal("peer_question"),
  questionId: z.string().min(1).max(80),
  peerName: z.string().min(1),
  peerSpecies: Species,
  itemTitle: z.string(),
  text: z.string().max(PEER_QUESTION_TEXT_MAX_CHARS),
  status: PeerQuestionStatusSchema.default("open"),
});
/**
 * 이 답이 끝났다. `messageId` = 이 답을 저장한 say의 eventId.
 * 멈추기(DR-90)로 끝났으면 `stopped: true`이고 `messageId`가 없다 (쓰던 글은 저장하지 않았다. 이미 저장한 카드는 남아 있다).
 */
const doneEvent = z.object({ type: z.literal("done"), messageId: z.string().min(1).optional(), stopped: z.literal(true).optional() }).refine((d) => d.messageId !== undefined || d.stopped === true, "done에는 messageId나 stopped가 있어야 한다");

/**
 * 첫 프레임을 낸 뒤 답이 실패했다 (저장하지 않는다, 이 요청의 응답 끝에 한 번 오고 연결이 닫힌다). 첫 프레임 전의 실패는 JSON 오류 응답이다.
 * `code`는 서버 오류 코드 (모르는 값은 INTERNAL). 서버는 이 프레임을 보낸 뒤 연결을 정상으로 닫지 않고 끊는다:
 * 옛 앱은 모르는 사건을 무시하고 정상으로 닫힌 스트림은 성공으로 보지만, 끊긴 스트림은 네트워크 오류로 보고 사람이 같은 키로 다시 보내게 한다.
 * 새 앱은 이 프레임을 읽는다. `done`이나 저장된 `say` 없이 닫힌 스트림도 실패로 본다.
 */
const errorEvent = z.object({ type: z.literal("error"), code: AppErrorCode.catch("INTERNAL") });

export const ChatEventSchema = z.discriminatedUnion("type", [
  tokenEvent,
  activityEvent,
  errorEvent,
  errandEvent,
  confirmCardEvent,
  liveCardEvent,
  suggestionEvent,
  blockedEvent,
  resultEvent,
  sayEvent,
  ratingEvent,
  askCardEvent,
  writeCardEvent,
  writeResultEvent,
  connectCardEvent,
  peerQuestionEvent,
  doneEvent,
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

/** 저장하는 사건만 (token, activity, error, done 뺀 것). GET /chat/stream은 이것만 싣는다 (api.md). token, activity, error, done은 POST /chat/messages 응답에만 온다. */
export const StoredChatEventSchema = z.discriminatedUnion("type", [
  errandEvent,
  confirmCardEvent,
  liveCardEvent,
  suggestionEvent,
  blockedEvent,
  resultEvent,
  sayEvent,
  ratingEvent,
  askCardEvent,
  writeCardEvent,
  writeResultEvent,
  connectCardEvent,
  peerQuestionEvent,
]);
export type StoredChatEvent = z.infer<typeof StoredChatEventSchema>;

/** 한 말의 글자 수 상한 (모델 비용 보호). 넘으면 서버가 `reason: "too_long"`으로 거절한다 (DR-94). */
export const CHAT_TEXT_MAX_CHARS = 2000;
/** 글자 수는 코드 포인트로 센다 (이모지 한 개가 둘로 세어지지 않게). 서버와 앱이 같은 수를 본다 */
export const chatTextLength = (text: string): number => Array.from(text).length;
export const isChatTextTooLong = (text: string): boolean => chatTextLength(text) > CHAT_TEXT_MAX_CHARS;

/**
 * 말 보내기를 서버가 거절한 이유 코드 (DR-94). 같은 말을 다시 보내도 같은 거절이라 앱이 "다시 보내기" 대신 이유와 "고쳐 쓰기"를 그린다.
 * 에러 응답의 `error.reason`에 실린다 (코드는 VALIDATION). 모르는 값은 앱이 "다시 보내기"로 둔다 (새 코드를 더해도 옛 앱이 깨지지 않게).
 */
export const CHAT_REJECT_REASONS = ["too_long"] as const;
export const ChatRejectReasonSchema = z.enum(CHAT_REJECT_REASONS);
export type ChatRejectReason = z.infer<typeof ChatRejectReasonSchema>;

/** 내 말풍선. 앱이 먼저 그린 말풍선과 clientMessageId로 맞춘다. */
export const UserMessageSchema = z.object({
  type: z.literal("user"),
  text: z.string(),
  clientMessageId: z.string().min(1).optional(),
  via: z.literal("interject").optional(),
  /** 상대 물음에 하는 답이다 (`peer_question`의 questionId, DR-102). 기록에서 이 값으로 인용 카드의 "답을 전했어요"를 다시 그린다. */
  replyTo: z.string().min(1).max(80).optional(),
  /** 사람이 멈추기를 눌러 이 말의 답이 멈췄다 (DR-94, 기록에서만 채워진다): 다시 열어도 내 말풍선 아래 "멈췄어요". 앱의 60초 포기(giveUp)는 남기지 않는다. */
  stopped: z.literal(true).optional(),
  /** 이 말에 붙은 사진 (기록에서만 채워진다. 보낼 때는 `POST /chat/messages`의 photoIds). `url: null` = 보관 기간이 지남. */
  photos: z.array(ChatPhotoViewSchema).min(1).max(CHAT_PHOTO_MAX_PER_MESSAGE).optional(),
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
    askCardEvent,
    writeCardEvent,
    writeResultEvent,
    connectCardEvent,
    peerQuestionEvent,
    UserMessageSchema,
  ]),
});
export type ChatHistoryItem = z.infer<typeof ChatHistoryItemSchema>;
