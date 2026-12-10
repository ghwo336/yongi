import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { AskOption, ChatEvent, ChatHistoryItem, UserMessage } from "@yongi/shared";
import { CHAT_PHOTO_MAX_PER_MESSAGE, CHAT_TEXT_MAX_CHARS, PEER_QUESTION_TEXT_MAX_CHARS, formatKstDate, isChatTextTooLong } from "@yongi/shared";
import { photoPlaceholder } from "../agent/llm/llm-provider";
import type { LlmImage, LlmMessage } from "../agent/llm/llm-provider";
import { AppError, ChatEventSchema, ChatHistoryItemSchema, UserMessageSchema } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, ChatPublishEvent, ChatReplaceCardEvent, ChatUserMessageEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { AgentService, GIVE_UP_REASON } from "../agent/agent.service";
import { CardsService } from "../cards/cards.service";
import { OWNER_ASK_BUBBLE_FOR_MODEL, isOwnerAskBubble } from "../market/market-copy";
import { MarketService } from "../market/market.service";
import { ChatNotifier } from "./chat-notify";
import { ChatStreamHub } from "./chat-stream.hub";
import type { StreamItem } from "./chat-stream.hub";
import { ChatPhotosRepository } from "./chat-photos.repository";
import { CHAT_PHOTO_SENT_TTL_MS, ChatPhotosService } from "./chat-photos.service";
import { ChatRepository } from "./chat.repository";
import type { ChatRow } from "./chat.repository";

export const HISTORY_PAGE_SIZE = 50;
/** `since`로 메울 때 한 번에 주는 상한. */
export const HISTORY_SINCE_LIMIT = 500;
/** 모델에 넘길 대화를 찾을 때 한 번에 읽는 행 수와 읽는 최대 횟수 (카드 같은 건너뛰는 행이 많아도 끝난다). */
const HISTORY_PAGE = 50;
const HISTORY_MAX_PAGES = 6;
/** 한 말의 글자 수 상한 (모델 비용 보호). 값의 원본은 shared (앱 문구도 이 값을 쓴다). */
export const MAX_USER_TEXT = CHAT_TEXT_MAX_CHARS;
/** 용이 답을 저장한 행의 client_message_id = 이 접두사 + 사용자 말의 clientMessageId. 같은 말에 답이 둘 저장되지 않는다 (멱등). */
const REPLY_KEY_PREFIX = "yongi-reply:";
/** 이 말의 차례에서 나간 카드를 저장한 행의 client_message_id = 이 접두사 + 사용자 말의 clientMessageId + ":" + 차례 번호. 같은 말이 다시 오면 차례를 다시 돌리지 않고 이 카드를 다시 보낸다 (심부름이 둘 생기지 않게). */
const CARD_KEY_PREFIX = "yongi-card:";
/** 질문 아래 선택지 줄(ask_card)의 저장 키 (DR-38). 답(say) 키와 같은 말에 묶여 같은 말이 다시 와도 한 번만 저장된다. */
const ASK_KEY_PREFIX = "yongi-ask:";
/** 한 말에 카드는 최대 이만큼 (agent 카드 도구 상한). */
const MAX_CARDS_PER_TURN = 2;
/** 멈추기를 기억하는 시간과 개수 (이 프로세스 안, 늦게 온 멈추기가 쌓이지 않게). */
const STOP_MEMORY_MS = 10 * 60_000;
const STOP_MEMORY_PER_USER = 20;
/** 멈추기 요청이 `giveUp`이었음을 AbortSignal.reason으로 알린다 (agent가 같은 값으로 "사람이 멈춘 것"과 "앱이 포기한 것"을 가른다) */
const GIVE_UP = GIVE_UP_REASON;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mustBeEventId(value: string, field: string): string {
  if (!UUID.test(value)) throw new AppError("VALIDATION", field + "는 eventId여야 한다", { field });
  return value.toLowerCase();
}

function toItem(row: ChatRow): ChatHistoryItem {
  return ChatHistoryItemSchema.parse({ eventId: row.id, atMs: row.createdAt.getTime(), event: row.contentJson });
}

/** POST /chat/messages 응답의 프레임 하나. `eventId`가 있으면 저장된 사건 (SSE `id:` 줄). */
export type ReplyFrame = { event: ChatEvent; eventId?: string };

/**
 * 대화 메시지 저장, 기록, 스트림, 사용자 말에 답하기 (chat.md). 사용자 말 받기(POST /chat/messages)와 기록, 연결 유지(스트림)는 실제로 있다.
 * 사건(errand.changed, call.event, suggestion.created)을 글로 바꿔 저장하는 일은 cards가 채워진 뒤다.
 * 저장하는 사건은 모두 eventId(= chat_messages.id)를 가진다. token, done은 저장하지 않는다.
 */
@Injectable()
export class ChatService {
  /**
   * 사용자마다 지금 답하는 말 하나 (이 프로세스 안). 같은 clientMessageId가 또 오면 끝나기를 기다려 그 결과를 다시 주고(모델은 한 번),
   * 다른 말이 오면 바쁘다고 거절한다 (비용 보호: 사용자당 동시 답 1개).
   */
  private readonly inFlight = new Map<string, { clientMessageId: string; done: Promise<void>; abort: AbortController }>();
  /**
   * 멈추기를 받은 말 (`userId:clientMessageId` -> 받은 때). 멈추기가 답이 시작되기 전에 먼저 닿아도(요청 순서가 바뀜) 그 말의 답은 시작하지 않고,
   * 멈춘 말이 같은 키로 다시 오면 같은 결과(멈춤)를 준다. 이 프로세스 안에만 있다 (재시작하면 잊는다: 멈춘 말은 답이 저장되지 않았으니 같은 키로 다시 오면 다시 답한다).
   */
  private readonly stops = new Map<string, number>();

  constructor(
    @Inject(ChatRepository) private readonly repo: ChatRepository,
    @Inject(ChatStreamHub) private readonly hub: ChatStreamHub,
    @Inject(ChatNotifier) private readonly notifier: ChatNotifier,
    @Inject(AgentService) private readonly agent: AgentService,
    // 아직 쓰지 않는 의존 (모듈 표: cards)
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ChatPhotosService) private readonly photos: ChatPhotosService,
    @Inject(ChatPhotosRepository) private readonly photoRepo: ChatPhotosRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MarketService) private readonly market: MarketService,
  ) {}

  /**
   * 기록. 기본은 가장 최근 쪽 (오래된 순서로 정렬해 준다). `cursor`는 위로 넘길 때 그 id보다 오래된 쪽,
   * `since`는 그 뒤의 것을 오래된 순서로 (끊긴 뒤 메우기). 둘을 같이 주면 VALIDATION.
   */
  async history(userId: string, query: { cursor?: string; since?: string }): Promise<{ messages: ChatHistoryItem[]; nextCursor?: string }> {
    if (query.cursor !== undefined && query.since !== undefined) throw new AppError("VALIDATION", "cursor와 since는 같이 쓸 수 없다", { field: "since" });
    if (query.since !== undefined) {
      const rows = await this.repo.after(userId, mustBeEventId(query.since, "since"), HISTORY_SINCE_LIMIT);
      return { messages: await this.withQuestionStatus(userId, await this.withPhotoUrls(userId, rows.map(toItem))) };
    }
    const cursor = query.cursor === undefined ? undefined : mustBeEventId(query.cursor, "cursor");
    const rows = await this.repo.latest(userId, cursor, HISTORY_PAGE_SIZE + 1);
    const page = rows.slice(0, HISTORY_PAGE_SIZE);
    const oldest = page.at(-1);
    return { messages: await this.withQuestionStatus(userId, await this.withPhotoUrls(userId, page.map(toItem).reverse())), ...(rows.length > HISTORY_PAGE_SIZE && oldest !== undefined ? { nextCursor: oldest.id } : {}) };
  }

  /** 사용자 말에 붙은 사진의 주소를 채운다 (저장된 말에는 id, w, h만 있다). 보관 기간이 지난 사진은 `url: null`. */
  private async withPhotoUrls(userId: string, items: ChatHistoryItem[]): Promise<ChatHistoryItem[]> {
    const out: ChatHistoryItem[] = [];
    for (const item of items) {
      if (item.event.type === "user" && item.event.photos !== undefined) out.push({ ...item, event: { ...item.event, photos: await this.photos.viewsOf(userId, item.event.photos) } });
      else out.push({ ...item, event: await this.market.resignPhotoUrls(item.event) }); // 매물 사진 주소는 5분짜리라 읽을 때마다 새로 서명한다 (DR-103)
    }
    return out;
  }

  /**
   * 상대 물음 인용 카드(`peer_question`)의 상태를 지금 값으로 다시 계산한다 (DR-105: open, answered, closed).
   * 저장된 사건의 값은 보낼 때의 값(open)이라 읽을 때마다 바꾼다. answered는 내가 `replyTo`로 보낸 말이 대화에 있을 때 (다른 기기에서 답해도 같다).
   */
  private async withQuestionStatus<T extends { event: { type: string } }>(userId: string, items: T[]): Promise<T[]> {
    const quoteOf = (item: T): Extract<ChatEvent, { type: "peer_question" }> | undefined => (item.event.type === "peer_question" ? (item.event as Extract<ChatEvent, { type: "peer_question" }>) : undefined);
    const ids = items.flatMap((item) => quoteOf(item)?.questionId ?? []);
    if (ids.length === 0) return items;
    const answered = await this.repo.repliedQuestionIds(userId, ids);
    const out: T[] = [];
    for (const item of items) {
      const quote = quoteOf(item);
      if (quote === undefined) out.push(item);
      else out.push({ ...item, event: { ...quote, status: await this.market.ownerQuestionStatus(quote.questionId, answered.has(quote.questionId)) } });
    }
    return out;
  }

  /** eventId(UUID) 모양이 아니면 VALIDATION. */
  assertEventId(value: string, field: string): void {
    mustBeEventId(value, field);
  }

  /**
   * 사용자 말을 저장한다. 같은 clientMessageId는 같은 행 (멱등).
   * `photoIds`가 있으면 말과 사진 붙이기를 한 트랜잭션에서 한다: 내 사진이고 아직 안 붙은 것만 (아니면 CHAT_PHOTO_INVALID, 말도 저장되지 않는다). 붙으면 보낸 뒤 30일로 보관 기간이 바뀐다.
   */
  async saveUserMessage(userId: string, message: UserMessage, photoIds: readonly string[] = []): Promise<{ eventId: string; created: boolean }> {
    const parsed = UserMessageSchema.parse(message);
    if (photoIds.length > 0 && parsed.clientMessageId !== undefined && (await this.repo.findByClientId(userId, parsed.clientMessageId)) === undefined) {
      const { photos: _ignored, ...plain } = parsed;
      const row = await this.photoRepo.insertUserMessageWithPhotos({ id: uuidv7(), userId, clientMessageId: parsed.clientMessageId, message: plain }, photoIds, this.clock.nowMs(), CHAT_PHOTO_SENT_TTL_MS);
      if (row !== undefined) return { eventId: row.id, created: true };
    } else if (photoIds.length === 0) {
      const { photos: _ignored, ...plain } = parsed;
      const row = await this.repo.insert({ id: uuidv7(), userId, role: "user", contentJson: plain, clientMessageId: parsed.clientMessageId ?? null });
      if (row !== undefined) return { eventId: row.id, created: true };
    }
    const existing = parsed.clientMessageId === undefined ? undefined : await this.repo.findByClientId(userId, parsed.clientMessageId);
    if (existing === undefined) throw new AppError("INTERNAL", "대화 메시지를 저장하지 못했다");
    return { eventId: existing.id, created: false };
  }

  /**
   * 용이 쪽 사건 하나를 저장하고 연결된 스트림에 보낸다. `token`, `done`은 저장하지 않고 id도 없어 여기로 오지 않는다.
   */
  async publish(userId: string, rawEvent: ChatEvent): Promise<StreamItem> {
    return this.publishWithId(userId, uuidv7(), rawEvent, null);
  }

  private async publishWithId(userId: string, id: string, rawEvent: ChatEvent, clientMessageId: string | null): Promise<StreamItem> {
    const event = ChatEventSchema.parse(rawEvent);
    if (event.type === "token" || event.type === "activity" || event.type === "error" || event.type === "done") throw new AppError("INTERNAL", event.type + " 사건은 저장하지 않는다");
    const row = await this.repo.insert({ id, userId, role: "yongi", contentJson: event, clientMessageId });
    if (row === undefined) {
      // 같은 키의 답이 먼저 저장됐다 (멱등): 던지지 않고 먼저 저장된 것을 돌려준다 (이미 나간 사건이라 다시 퍼뜨리지 않는다)
      const existing = clientMessageId === null ? undefined : await this.repo.findByClientId(userId, clientMessageId);
      if (existing !== undefined) return { eventId: existing.id, event: ChatEventSchema.parse(existing.contentJson) };
      throw new AppError("INTERNAL", "대화 사건을 저장하지 못했다");
    }
    const item: StreamItem = { eventId: row.id, event };
    this.hub.publish(userId, item);
    // 다른 프로세스(api <-> 작업자)의 스트림 연결에도 보낸다 (LISTEN/NOTIFY)
    await this.notifier.notify(userId, row.id);
    return item;
  }

  /**
   * 사용자 말 하나에 용이가 답한다 (POST /chat/messages). 저장(멱등) → 같은 말의 답이 이미 있으면 그대로 다시 보내고 모델은 부르지 않는다
   * → 없으면 agent.runTurn(최근 대화 20개). 글 조각은 `token` 프레임, 끝에 저장한 `say`(id = eventId)와 `done`.
   * 저장한 say는 연결된 /chat/stream에도 나간다. 첫 프레임을 내기 전의 오류는 HTTP 오류로, 낸 뒤의 오류는 `error` 사건으로 간다 (컨트롤러가 첫 프레임을 기다린다).
   * 첫 프레임 뒤에 실패하면 `error { code }` 사건 하나를 보내고 끝난다 (저장하지 않는다). 받는 쪽이 끊겨도 이 함수는 끝까지 돌아 답을 저장한다 (기록과 이어받기로 만난다). 실패한 말은 답이 없어서, 같은 키로 다시 오면 다시 묻는다.
   */
  async *reply(userId: string, body: { text: string; clientMessageId: string; photoIds?: readonly string[]; replyTo?: string }): AsyncGenerator<ReplyFrame> {
    const photoIds = body.photoIds ?? [];
    if (photoIds.length > CHAT_PHOTO_MAX_PER_MESSAGE || new Set(photoIds).size !== photoIds.length) throw new AppError("VALIDATION", "사진은 서로 다른 " + CHAT_PHOTO_MAX_PER_MESSAGE + "장까지다", { field: "photoIds" });
    if (photoIds.some((id) => !UUID.test(id))) throw new AppError("VALIDATION", "사진 id가 맞지 않는다", { field: "photoIds" });
    if (body.text === "" && photoIds.length === 0) throw new AppError("VALIDATION", "글이나 사진이 있어야 한다", { field: "text" });
    if (isChatTextTooLong(body.text)) throw new AppError("VALIDATION", "말이 너무 길다 (" + MAX_USER_TEXT + "자까지)", { field: "text", reason: "too_long" });
    // 용이 답을 저장하는 키와 겹치지 못하게 한다
    if (body.clientMessageId.startsWith(REPLY_KEY_PREFIX) || body.clientMessageId.startsWith(CARD_KEY_PREFIX) || body.clientMessageId.startsWith(ASK_KEY_PREFIX)) throw new AppError("VALIDATION", "clientMessageId를 이렇게 시작할 수 없다", { field: "clientMessageId" });
    const replyKey = REPLY_KEY_PREFIX + body.clientMessageId;
    // 상대 물음에 하는 답 (인용 카드의 답하기): 용이(모델)를 거치지 않는다
    if (body.replyTo !== undefined) return yield* this.replyToPeerQuestion(userId, { text: body.text, clientMessageId: body.clientMessageId, replyTo: body.replyTo, hasPhotos: photoIds.length > 0 });

    // 지금 답하는 말이 있으면: 같은 말은 끝나기를 기다려 그 결과를 다시 주고, 멈추기를 받은 앞의 답은 끝나기를 기다린 뒤 이 말을 처리하고(DR-90, 앱이 새 말을 보내면 앞의 답을 멈추고 이어 보낸다),
    // 멈추기를 받지 않은 앞의 답이 있으면 바쁘다고 거절한다 (비용 보호: 사용자당 동시 답 1개)
    for (;;) {
      const running = this.inFlight.get(userId);
      if (running === undefined) break;
      if (running.clientMessageId === body.clientMessageId) {
        // 같은 말이 또 왔다: 끝나기를 기다려 그 결과를 다시 준다 (모델은 한 번)
        await running.done;
        const after = await this.repo.findByClientId(userId, replyKey);
        if (after === undefined) {
          if (this.stopWasRequested(userId, body.clientMessageId)) {
            await this.markStopped(userId, body.clientMessageId);
            yield { event: { type: "done", stopped: true } };
            return;
          }
          // 앞의 실행이 앱의 포기(giveUp)로 끊겼다: 사람이 같은 키로 다시 보냈으니 이 말을 이어서 처리한다 (카드가 이미 나갔으면 그 카드로 마무리한다)
          if (running.abort.signal.reason === GIVE_UP) continue;
          throw new AppError("SERVICE_UNAVAILABLE", "답을 만들지 못했다");
        }
        return yield* this.replayFrames(userId, body.clientMessageId, after);
      }
      if (!running.abort.signal.aborted) throw new AppError("SERVICE_UNAVAILABLE", "아직 앞의 말에 답하는 중이다");
      await running.done;
    }
    let release!: () => void;
    const abort = new AbortController();
    this.inFlight.set(userId, { clientMessageId: body.clientMessageId, done: new Promise<void>((resolve) => (release = resolve)), abort });
    const signal = abort.signal;
    try {
      const saved = await this.saveUserMessage(userId, { type: "user", text: body.text, clientMessageId: body.clientMessageId }, photoIds);
      let savedStopped = false; // 서버가 다시 떠도 남는 멈춤: 저장된 말 행이 멈춘 말이다 (같은 키로 다시 오면 모델을 부르지 않는다)
      if (!saved.created) {
        // 같은 키로 다른 글이나 다른 사진이 왔다 (api.md 멱등: 첫 결과가 기준이다). 첫 말과 다르면 거절한다
        const first = await this.repo.findByClientId(userId, body.clientMessageId);
        const firstContent = first?.contentJson as { text?: unknown; photos?: { id: string }[] } | undefined;
        const firstIds = (firstContent?.photos ?? []).map((p) => p.id);
        savedStopped = (first?.contentJson as { stopped?: unknown } | undefined)?.stopped === true;
        if (firstContent?.text !== body.text || firstIds.length !== photoIds.length || firstIds.some((id, i) => id !== photoIds[i])) throw new AppError("VALIDATION", "같은 clientMessageId에 다른 글을 보낼 수 없다", { field: "clientMessageId" });
      }
      // 슬롯을 잡은 뒤에 다시 본다 (앞서 끝난 요청이 방금 저장했을 수 있다)
      const stored = await this.repo.findByClientId(userId, replyKey);
      if (stored !== undefined) return yield* this.replayFrames(userId, body.clientMessageId, stored);
      // 멈추기가 먼저 닿았다 (또는 멈춘 말이 다시 왔다): 모델을 부르지 않는다
      if (this.stopWasRequested(userId, body.clientMessageId) || savedStopped) {
        await this.markStopped(userId, body.clientMessageId);
        yield { event: { type: "done", stopped: true } };
        return;
      }

      // 이 말의 차례에서 카드가 이미 나갔는데 답(say)이 없다: 차례를 다시 돌리면 심부름과 카드가 또 생긴다. 저장된 카드와 그 카드의 용이 말로 답을 마무리한다
      const earlier = await this.cardsOfMessage(userId, body.clientMessageId);
      if (earlier.length > 0) {
        for (const row of earlier) yield { event: ChatEventSchema.parse(row.contentJson), eventId: row.id };
        const lastCard = ChatEventSchema.parse(earlier[earlier.length - 1]?.contentJson);
        const messageId = uuidv7();
        const say = await this.publishWithId(userId, messageId, { type: "say", messageId, text: lastCard.type === "confirm_card" || lastCard.type === "write_card" || lastCard.type === "connect_card" ? lastCard.card.say : "카드를 보냈어용" }, replyKey);
        yield { event: say.event, eventId: say.eventId };
        yield { event: { type: "done", messageId: say.eventId } };
        return;
      }

      // 첫 "지금 하는 일"(thinking, 사진이 든 말은 photo)은 앱이 보내자마자 스스로 둔다: 서버가 먼저 프레임을 내면 첫 모델 호출의 실패가 JSON 오류가 아니라 error 사건이 된다.
      // 서버는 도구를 부를 때 그 kind를 보낸다 (agent `activity` 옵션, 같은 일은 거듭 보내지 않는다)
      // 이 말의 사진 (서버 사본만, 모델에 그림으로). 못 읽었으면 글 자리로 대신한다
      const images = await this.photos.imagesFor(userId, photoIds);
      const modelText = photoIds.length > 0 && images.length === 0 ? (body.text === "" ? "" : body.text + "\n") + photoPlaceholder(photoIds.length, formatKstDate(this.clock.nowMs())) : body.text;
      const history = await this.historyForModel(userId, saved.eventId, photoIds.length > 0);
      // 첫 프레임을 낸 뒤의 실패(예: 도구 뒤 둘째 모델 호출 실패)는 이미 200 SSE라 JSON 오류로 보낼 수 없다:
      // 저장하지 않는 `error { code }` 사건을 하나 보내고 끝낸다 (앱이 "답을 받지 못했어요"로 그린다). 첫 프레임 전의 실패는 그대로 던져 JSON 오류가 된다
      let sent = false;
      try {
        let cardCount = 0;
        let text = "";
        let ask: AskOption[] | undefined;
        for await (const turnEvent of this.agent.runTurn(userId, { kind: "user_message", text: modelText, ...(images.length === 0 ? {} : { images }) }, history, { activity: true, signal })) {
          if (turnEvent.type === "activity") {
            sent = true;
            yield { event: { type: "activity", kind: turnEvent.kind } };
            continue;
          }
          if (turnEvent.type === "ask") {
            ask = turnEvent.options; // 질문 말풍선(say)을 저장한 뒤에 그 아래 줄로 저장한다
            continue;
          }
          if (turnEvent.type === "write_card" || turnEvent.type === "connect_card") {
            // 쓰기 확인 카드와 연결 카드: 확인 카드와 같은 길로 저장하고 보낸다 (기록과 이어받기)
            const saved = await this.publishWithId(userId, uuidv7(), turnEvent.type === "write_card" ? { type: "write_card", card: turnEvent.card } : { type: "connect_card", card: turnEvent.card }, CARD_KEY_PREFIX + body.clientMessageId + ":" + cardCount++);
            sent = true;
            yield { event: saved.event, eventId: saved.eventId };
            continue;
          }
          if (turnEvent.type === "card") {
            // 서버가 만든 확인 카드: 저장하고(기록과 이어받기) 이 응답과 연결된 스트림에 보낸다
            const card = await this.publishWithId(userId, uuidv7(), { type: "confirm_card", card: turnEvent.card }, CARD_KEY_PREFIX + body.clientMessageId + ":" + cardCount++);
            sent = true;
            yield { event: card.event, eventId: card.eventId };
            continue;
          }
          text += turnEvent.text;
          sent = true;
          yield { event: { type: "token", text: turnEvent.text } };
        }
        if (signal.aborted) {
          // 멈춤 (DR-90): 쓰던 글과 질문 선택지는 저장하지 않는다. 이미 저장한 카드는 그대로 두고 (카드는 사람이 눌러야 움직인다) 끝만 알린다
          if (signal.reason !== GIVE_UP) {
            this.rememberStop(userId, body.clientMessageId);
            await this.markStopped(userId, body.clientMessageId);
          }
          sent = true;
          yield { event: { type: "done", stopped: true } };
          return;
        }
        if (text.trim() === "") throw new AppError("SERVICE_UNAVAILABLE", "답이 비어 있다");
        const messageId = uuidv7();
        const item = await this.publishWithId(userId, messageId, { type: "say", messageId, text }, replyKey);
        sent = true;
        yield { event: item.event, eventId: item.eventId };
        if (ask !== undefined) {
          const asked = await this.publishWithId(userId, uuidv7(), { type: "ask_card", options: ask }, ASK_KEY_PREFIX + body.clientMessageId);
          sent = true;
          yield { event: asked.event, eventId: asked.eventId };
        }
        sent = true;
        yield { event: { type: "done", messageId: item.eventId } };
      } catch (error) {
        if (!sent) throw error;
        new Logger("Chat").warn("답을 끝내지 못했다: " + (error instanceof Error ? error.message : String(error)));
        yield { event: { type: "error", code: error instanceof AppError ? error.code : "INTERNAL" } };
      }
    } finally {
      this.inFlight.delete(userId);
      release();
    }
  }

  /**
   * 상대 용이의 물음에 판매자(나)가 하는 답 (`replyTo`, DR-102). 모델 차례를 돌리지 않는다: 이 말이 있는 차례에 모델이 또 전하거나 다른 일을 벌일 길을 두지 않는다 (용이가 짐작해 전하지 않는다).
   * 서버가 이 물음이 내 거래의 열린 물음인지 보고(market.relayOwnerAnswer: 거르기, 한계 가격 가림, 한 번만 닫힘, 구매자 용이의 차례 열기) 전한 뒤에야 내 말을 보통 말로 저장한다
   * (닫혔거나 바뀐 물음이면 MARKET_QUESTION_CLOSED, 남의 것이거나 없으면 NOT_FOUND이고 말은 저장되지 않는다). 응답은 `done { messageId = 저장한 내 말의 eventId }` 하나다 (용이 말은 없다).
   * 같은 clientMessageId가 다시 오면 다시 전하지 않고 같은 done을 준다 (앱이 응답을 못 받았을 때 같은 키로 한 번 더 묻는 예외).
   * 물음을 닫을 때 이 말의 clientMessageId를 거래에 적어 두므로(deals.owner_answer_key), 전한 뒤 내 말을 저장하기 전에 죽어도 같은 키의 재시도는 `already`로 성공하고 내 말을 저장한다.
   * 한계: 물음을 닫은 뒤 이야기에 줄을 적기 전에 죽으면 재시도는 성공으로 끝나지만 줄은 적히지 않았다 (닫기와 적기가 한 트랜잭션이 아니다).
   */
  private async *replyToPeerQuestion(userId: string, body: { text: string; clientMessageId: string; replyTo: string; hasPhotos: boolean }): AsyncGenerator<ReplyFrame> {
    if (body.hasPhotos) throw new AppError("VALIDATION", "물음에 하는 답에는 사진을 붙일 수 없다", { field: "photoIds" });
    if (body.text.trim() === "") throw new AppError("VALIDATION", "답이 비어 있다", { field: "text" });
    // 상대에게 가는 글이라 물음과 같은 300자까지 (앱도 같은 한도로 먼저 막는다)
    if (Array.from(body.text).length > PEER_QUESTION_TEXT_MAX_CHARS) throw new AppError("VALIDATION", "답이 너무 길다 (" + PEER_QUESTION_TEXT_MAX_CHARS + "자까지)", { field: "text", reason: "too_long" });
    const first = await this.repo.findByClientId(userId, body.clientMessageId);
    if (first !== undefined) {
      const content = first.contentJson as { text?: unknown; replyTo?: unknown };
      if (content.text !== body.text || content.replyTo !== body.replyTo) throw new AppError("VALIDATION", "같은 clientMessageId에 다른 글을 보낼 수 없다", { field: "clientMessageId" });
      yield { event: { type: "done", messageId: first.id } };
      return;
    }
    const out = await this.market.relayOwnerAnswer(userId, body.replyTo, body.text, body.clientMessageId);
    if (out.status === "unknown") throw new AppError("NOT_FOUND", "답할 물음이 없다", { field: "replyTo" });
    // already: 같은 말이 이미 전해졌다 (내 말만 저장하고 끝낸다)
    if (out.status !== "written" && out.status !== "already") throw new AppError("MARKET_QUESTION_CLOSED", "그 물음은 이미 닫혔거나 바뀌었다. 아무것도 전하지 않았다", { field: "replyTo" });
    const saved = await this.saveUserMessage(userId, { type: "user", text: body.text, clientMessageId: body.clientMessageId, replyTo: body.replyTo });
    yield { event: { type: "done", messageId: saved.eventId } };
  }

  /**
   * 멈추기 (POST /chat/messages/:clientMessageId/stop, 204). 그 말의 답을 쓰는 중이면 끊고(`reply`가 `done { stopped: true }`로 끝낸다),
   * 아직 시작 전이거나 이미 끝났으면 아무것도 하지 않는다 (멱등, 시작 전이면 기억해 두었다가 시작하지 않는다).
   * 멈추기는 글 쓰기와 다음 모델 호출만 멈춘다. 이미 시작한 도구는 끝까지 하고, 이미 띄운 카드, 사용자가 확인한 결제, 전화, 쓰기는 건드리지 않는다:
   * 그것들은 확인 토큰이 있는 따로 온 요청이라 이 길에 없다 (CLAUDE.md 3, 9).
   */
  // 한계: 늦게 닿은 giveUp은 같은 키의 새 실행도 끊는다 (실행 번호로 가르지 않는다). 앱은 같은 키를 다시 보내기 전에 보내는 중인 멈추기를 3초까지 기다려 이 경우를 줄인다
  stop(userId: string, clientMessageId: string, opts: { giveUp?: boolean } = {}): void {
    const running = this.inFlight.get(userId);
    // giveUp(앱이 60초 기다리다 포기): 쓰던 답은 끊지만 멈춘 말로 기억하지 않는다. 같은 키로 사람이 다시 보내면 다시 답한다
    if (running?.clientMessageId === clientMessageId) running.abort.abort(opts.giveUp === true ? GIVE_UP : undefined);
    if (opts.giveUp !== true) this.rememberStop(userId, clientMessageId);
  }

  /**
   * 사람이 멈춘 말을 내 말 행에 적어 둔다 (DR-94): 기록에서 내 말풍선 아래 "멈췄어요"가 다시 열어도 남는다. giveUp(앱이 60초 기다리다 포기)은 부르지 않는다.
   * 말 행이 아직 없거나 사진 첨부 말이어도 같다 (있는 행에만 적는다, 두 번 불러도 같다).
   */
  private async markStopped(userId: string, clientMessageId: string): Promise<void> {
    await this.repo.markUserStopped(userId, clientMessageId);
  }

  private rememberStop(userId: string, clientMessageId: string): void {
    const now = this.clock.nowMs();
    for (const [key, at] of this.stops) if (now - at > STOP_MEMORY_MS) this.stops.delete(key);
    const key = userId + ":" + clientMessageId;
    this.stops.delete(key); // 다시 넣어 순서를 새로 한다 (가장 오래된 것부터 버리려고)
    this.stops.set(key, now);
    // 사용자마다 상한: 한 사람이 많이 보내도 다른 사람의 기억을 밀어내지 못한다
    const mine = [...this.stops.keys()].filter((k) => k.startsWith(userId + ":"));
    for (const k of mine.slice(0, Math.max(0, mine.length - STOP_MEMORY_PER_USER))) this.stops.delete(k);
  }

  private stopWasRequested(userId: string, clientMessageId: string): boolean {
    const at = this.stops.get(userId + ":" + clientMessageId);
    return at !== undefined && this.clock.nowMs() - at <= STOP_MEMORY_MS;
  }

  private async cardsOfMessage(userId: string, clientMessageId: string): Promise<ChatRow[]> {
    const rows: ChatRow[] = [];
    for (let n = 0; n < MAX_CARDS_PER_TURN; n += 1) {
      const row = await this.repo.findByClientId(userId, CARD_KEY_PREFIX + clientMessageId + ":" + n);
      if (row !== undefined) rows.push(row);
    }
    return rows;
  }

  private async *replayFrames(userId: string, clientMessageId: string, row: ChatRow): AsyncGenerator<ReplyFrame> {
    yield { event: ChatEventSchema.parse(row.contentJson), eventId: row.id };
    const asked = await this.repo.findByClientId(userId, ASK_KEY_PREFIX + clientMessageId);
    if (asked !== undefined) yield { event: ChatEventSchema.parse(asked.contentJson), eventId: asked.id };
    yield { event: { type: "done", messageId: row.id } };
  }

  /**
   * 이 말 앞의 최근 대화: 사용자 말과 용이 say를 LLM_HISTORY_TURNS개까지 (카드와 심부름 사건 행은 세지 않고 건너뛴다), 오래된 순서.
   * 카드와 심부름 사건은 아직 모델에 주지 않는다.
   * 사진 (Y-35): 이 말에 사진이 있으면 그것만 그림이다. 없으면 이 창 안에서 가장 최근에 사진을 보낸 말의 사진(최대 4장)만 그림으로 가고,
   * 그보다 오래된 사진은 "[사진 n장, 날짜]" 자리 글만 간다 (그림은 비용이 크고, 오래된 사진 속 글이 지금 차례를 움직이지 못하게).
   */
  private async historyForModel(userId: string, beforeEventId: string, currentHasPhotos: boolean): Promise<LlmMessage[]> {
    type Entry = { message: LlmMessage; photos: { ids: string[]; atMs: number } | undefined };
    const entries: Entry[] = []; // 최신이 앞
    let cursor = beforeEventId;
    for (let page = 0; page < HISTORY_MAX_PAGES && entries.length < this.config.llm.historyTurns; page += 1) {
      const rows = await this.repo.latest(userId, cursor, HISTORY_PAGE);
      for (const row of rows) {
        const content = row.contentJson as { type?: string; text?: unknown; photos?: { id: string }[] };
        if (typeof content.text !== "string") continue;
        if (row.role === "user" && content.type === "user") {
          const ids = (content.photos ?? []).map((p) => p.id);
          entries.push({ message: { role: "user", content: content.text }, photos: ids.length === 0 ? undefined : { ids, atMs: row.createdAt.getTime() } });
        } else if (row.role === "yongi" && content.type === "say") entries.push({ message: { role: "assistant", content: isOwnerAskBubble(content.text) ? OWNER_ASK_BUBBLE_FOR_MODEL : content.text }, photos: undefined });
        if (entries.length >= this.config.llm.historyTurns) break;
      }
      const last = rows.at(-1);
      if (rows.length < HISTORY_PAGE || last === undefined) break;
      cursor = last.id;
    }
    let pictureLeft = !currentHasPhotos;
    for (const entry of entries) {
      if (entry.photos === undefined) continue;
      let images: LlmImage[] = [];
      if (pictureLeft) {
        pictureLeft = false; // 가장 최근 묶음 하나만 (읽지 못해도 그 앞의 오래된 묶음에 그림을 넘기지 않는다)
        images = await this.photos.imagesFor(userId, entry.photos.ids);
      }
      if (images.length > 0) entry.message = { ...entry.message, images };
      else {
        const note = photoPlaceholder(entry.photos.ids.length, formatKstDate(entry.photos.atMs));
        entry.message = { ...entry.message, content: entry.message.content === "" ? note : entry.message.content + "\n" + note };
      }
    }
    return entries.map((e) => e.message).reverse();
  }

  /** 끊긴 연결이 `Last-Event-ID`로 이어받을 때 그 뒤의 저장된 사건 (사용자 말은 제외, 용이 쪽 사건만). */
  async replayAfter(userId: string, lastEventId: string): Promise<StreamItem[]> {
    const rows = await this.repo.after(userId, mustBeEventId(lastEventId, "Last-Event-ID"), HISTORY_SINCE_LIMIT);
    const items: StreamItem[] = [];
    for (const row of rows) {
      if (row.role !== "yongi") continue;
      items.push({ eventId: row.id, event: await this.market.resignPhotoUrls(ChatEventSchema.parse(row.contentJson)) });
    }
    return await this.withQuestionStatus(userId, items);
  }

  /** 다른 모듈(errand-actions 등)이 낸 대화 사건을 저장하고 스트림에 보낸다 (그 모듈은 chat을 import할 수 없다). */
  @OnEvent(EVENTS.chatPublish)
  async onChatPublish(event: ChatPublishEvent): Promise<void> {
    await this.publish(event.userId, event.event);
  }

  /** 주문 옵션 바꾸기(DR-70): 저장된 확인 카드를 같은 자리에서 새 값으로 (다시 읽으면 바뀐 카드가 나온다). 스트림에는 보내지 않는다 (앱은 응답으로 같은 카드를 바꾼다). */
  @OnEvent(EVENTS.chatReplaceCard)
  async onChatReplaceCard(event: ChatReplaceCardEvent): Promise<void> {
    const parsed = ChatEventSchema.parse({ type: "confirm_card", card: event.card });
    if (parsed.type === "confirm_card") await this.repo.replaceLatestCard(event.userId, parsed.card.errandId, parsed.card);
  }

  /** 다른 모듈이 사용자 말을 대신 저장해 달라는 요청 (통화 중 끼어들기: `via: interject`). 같은 clientMessageId는 한 번만 저장된다. */
  @OnEvent(EVENTS.chatUserMessage)
  async onChatUserMessage(event: ChatUserMessageEvent): Promise<void> {
    await this.saveUserMessage(event.userId, event.message);
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.removeAllOf(event.userId);
  }
}
