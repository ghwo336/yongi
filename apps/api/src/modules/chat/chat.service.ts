import { Inject, Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { AskOption, ChatEvent, ChatHistoryItem, UserMessage } from "@yongi/shared";
import type { LlmMessage } from "../agent/llm/llm-provider";
import { AppError, ChatEventSchema, ChatHistoryItemSchema, UserMessageSchema } from "@yongi/shared";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, ChatPublishEvent, ChatUserMessageEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { AgentService } from "../agent/agent.service";
import { CardsService } from "../cards/cards.service";
import { ChatNotifier } from "./chat-notify";
import { ChatStreamHub } from "./chat-stream.hub";
import type { StreamItem } from "./chat-stream.hub";
import { ChatRepository } from "./chat.repository";
import type { ChatRow } from "./chat.repository";

export const HISTORY_PAGE_SIZE = 50;
/** `since`로 메울 때 한 번에 주는 상한. */
export const HISTORY_SINCE_LIMIT = 500;
/** 모델에 넘길 대화를 찾을 때 한 번에 읽는 행 수와 읽는 최대 횟수 (카드 같은 건너뛰는 행이 많아도 끝난다). */
const HISTORY_PAGE = 50;
const HISTORY_MAX_PAGES = 6;
/** 한 말의 글자 수 상한 (모델 비용 보호). */
export const MAX_USER_TEXT = 2000;
/** 용이 답을 저장한 행의 client_message_id = 이 접두사 + 사용자 말의 clientMessageId. 같은 말에 답이 둘 저장되지 않는다 (멱등). */
const REPLY_KEY_PREFIX = "yongi-reply:";
/** 이 말의 차례에서 나간 카드를 저장한 행의 client_message_id = 이 접두사 + 사용자 말의 clientMessageId + ":" + 차례 번호. 같은 말이 다시 오면 차례를 다시 돌리지 않고 이 카드를 다시 보낸다 (심부름이 둘 생기지 않게). */
const CARD_KEY_PREFIX = "yongi-card:";
/** 질문 아래 선택지 줄(ask_card)의 저장 키 (DR-38). 답(say) 키와 같은 말에 묶여 같은 말이 다시 와도 한 번만 저장된다. */
const ASK_KEY_PREFIX = "yongi-ask:";
/** 한 말에 카드는 최대 이만큼 (agent 카드 도구 상한). */
const MAX_CARDS_PER_TURN = 2;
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
  private readonly inFlight = new Map<string, { clientMessageId: string; done: Promise<void> }>();

  constructor(
    @Inject(ChatRepository) private readonly repo: ChatRepository,
    @Inject(ChatStreamHub) private readonly hub: ChatStreamHub,
    @Inject(ChatNotifier) private readonly notifier: ChatNotifier,
    @Inject(AgentService) private readonly agent: AgentService,
    // 아직 쓰지 않는 의존 (모듈 표: cards)
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * 기록. 기본은 가장 최근 쪽 (오래된 순서로 정렬해 준다). `cursor`는 위로 넘길 때 그 id보다 오래된 쪽,
   * `since`는 그 뒤의 것을 오래된 순서로 (끊긴 뒤 메우기). 둘을 같이 주면 VALIDATION.
   */
  async history(userId: string, query: { cursor?: string; since?: string }): Promise<{ messages: ChatHistoryItem[]; nextCursor?: string }> {
    if (query.cursor !== undefined && query.since !== undefined) throw new AppError("VALIDATION", "cursor와 since는 같이 쓸 수 없다", { field: "since" });
    if (query.since !== undefined) {
      const rows = await this.repo.after(userId, mustBeEventId(query.since, "since"), HISTORY_SINCE_LIMIT);
      return { messages: rows.map(toItem) };
    }
    const cursor = query.cursor === undefined ? undefined : mustBeEventId(query.cursor, "cursor");
    const rows = await this.repo.latest(userId, cursor, HISTORY_PAGE_SIZE + 1);
    const page = rows.slice(0, HISTORY_PAGE_SIZE);
    const oldest = page.at(-1);
    return { messages: page.map(toItem).reverse(), ...(rows.length > HISTORY_PAGE_SIZE && oldest !== undefined ? { nextCursor: oldest.id } : {}) };
  }

  /** eventId(UUID) 모양이 아니면 VALIDATION. */
  assertEventId(value: string, field: string): void {
    mustBeEventId(value, field);
  }

  /** 사용자 말을 저장한다. 같은 clientMessageId는 같은 행 (멱등). */
  async saveUserMessage(userId: string, message: UserMessage): Promise<{ eventId: string; created: boolean }> {
    const parsed = UserMessageSchema.parse(message);
    const row = await this.repo.insert({
      id: uuidv7(),
      userId,
      role: "user",
      contentJson: parsed,
      clientMessageId: parsed.clientMessageId ?? null,
    });
    if (row !== undefined) return { eventId: row.id, created: true };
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
    if (event.type === "token" || event.type === "done") throw new AppError("INTERNAL", event.type + " 사건은 저장하지 않는다");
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
   * 저장한 say는 연결된 /chat/stream에도 나간다. 첫 프레임을 내기 전의 오류는 보통 HTTP 오류로 간다 (컨트롤러가 첫 프레임을 기다린다).
   * 받는 쪽이 끊겨도 이 함수는 끝까지 돌아 답을 저장한다 (기록과 이어받기로 만난다). 실패한 말은 답이 없어서, 같은 키로 다시 오면 다시 묻는다.
   */
  async *reply(userId: string, body: { text: string; clientMessageId: string }): AsyncGenerator<ReplyFrame> {
    if (body.text.length > MAX_USER_TEXT) throw new AppError("VALIDATION", "말이 너무 길다 (" + MAX_USER_TEXT + "자까지)", { field: "text" });
    // 용이 답을 저장하는 키와 겹치지 못하게 한다
    if (body.clientMessageId.startsWith(REPLY_KEY_PREFIX) || body.clientMessageId.startsWith(CARD_KEY_PREFIX) || body.clientMessageId.startsWith(ASK_KEY_PREFIX)) throw new AppError("VALIDATION", "clientMessageId를 이렇게 시작할 수 없다", { field: "clientMessageId" });
    const replyKey = REPLY_KEY_PREFIX + body.clientMessageId;

    const running = this.inFlight.get(userId);
    if (running !== undefined) {
      if (running.clientMessageId !== body.clientMessageId) throw new AppError("SERVICE_UNAVAILABLE", "아직 앞의 말에 답하는 중이다");
      // 같은 말이 또 왔다: 끝나기를 기다려 그 결과를 다시 준다 (모델은 한 번)
      await running.done;
      const after = await this.repo.findByClientId(userId, replyKey);
      if (after === undefined) throw new AppError("SERVICE_UNAVAILABLE", "답을 만들지 못했다");
      return yield* this.replayFrames(userId, body.clientMessageId, after);
    }
    let release!: () => void;
    this.inFlight.set(userId, { clientMessageId: body.clientMessageId, done: new Promise<void>((resolve) => (release = resolve)) });
    try {
      const saved = await this.saveUserMessage(userId, { type: "user", text: body.text, clientMessageId: body.clientMessageId });
      if (!saved.created) {
        // 같은 키로 다른 글이 왔다 (api.md 멱등: 첫 결과가 기준이다). 첫 말과 다르면 거절한다
        const first = await this.repo.findByClientId(userId, body.clientMessageId);
        if ((first?.contentJson as { text?: unknown } | undefined)?.text !== body.text) throw new AppError("VALIDATION", "같은 clientMessageId에 다른 글을 보낼 수 없다", { field: "clientMessageId" });
      }
      // 슬롯을 잡은 뒤에 다시 본다 (앞서 끝난 요청이 방금 저장했을 수 있다)
      const stored = await this.repo.findByClientId(userId, replyKey);
      if (stored !== undefined) return yield* this.replayFrames(userId, body.clientMessageId, stored);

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

      const history = await this.historyForModel(userId, saved.eventId);
      let cardCount = 0;
      let text = "";
      let ask: AskOption[] | undefined;
      for await (const turnEvent of this.agent.runTurn(userId, { kind: "user_message", text: body.text }, history)) {
        if (turnEvent.type === "ask") {
          ask = turnEvent.options; // 질문 말풍선(say)을 저장한 뒤에 그 아래 줄로 저장한다
          continue;
        }
        if (turnEvent.type === "write_card" || turnEvent.type === "connect_card") {
          // 쓰기 확인 카드와 연결 카드: 확인 카드와 같은 길로 저장하고 보낸다 (기록과 이어받기)
          const saved = await this.publishWithId(userId, uuidv7(), turnEvent.type === "write_card" ? { type: "write_card", card: turnEvent.card } : { type: "connect_card", card: turnEvent.card }, CARD_KEY_PREFIX + body.clientMessageId + ":" + cardCount++);
          yield { event: saved.event, eventId: saved.eventId };
          continue;
        }
        if (turnEvent.type === "card") {
          // 서버가 만든 확인 카드: 저장하고(기록과 이어받기) 이 응답과 연결된 스트림에 보낸다
          const card = await this.publishWithId(userId, uuidv7(), { type: "confirm_card", card: turnEvent.card }, CARD_KEY_PREFIX + body.clientMessageId + ":" + cardCount++);
          yield { event: card.event, eventId: card.eventId };
          continue;
        }
        text += turnEvent.text;
        yield { event: { type: "token", text: turnEvent.text } };
      }
      if (text.trim() === "") throw new AppError("SERVICE_UNAVAILABLE", "답이 비어 있다");
      const messageId = uuidv7();
      const item = await this.publishWithId(userId, messageId, { type: "say", messageId, text }, replyKey);
      yield { event: item.event, eventId: item.eventId };
      if (ask !== undefined) {
        const asked = await this.publishWithId(userId, uuidv7(), { type: "ask_card", options: ask }, ASK_KEY_PREFIX + body.clientMessageId);
        yield { event: asked.event, eventId: asked.eventId };
      }
      yield { event: { type: "done", messageId: item.eventId } };
    } finally {
      this.inFlight.delete(userId);
      release();
    }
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
   */
  private async historyForModel(userId: string, beforeEventId: string): Promise<LlmMessage[]> {
    const turns: LlmMessage[] = [];
    let cursor = beforeEventId;
    for (let page = 0; page < HISTORY_MAX_PAGES && turns.length < this.config.llm.historyTurns; page += 1) {
      const rows = await this.repo.latest(userId, cursor, HISTORY_PAGE);
      for (const row of rows) {
        const content = row.contentJson as { type?: string; text?: unknown };
        if (typeof content.text !== "string") continue;
        if (row.role === "user" && content.type === "user") turns.push({ role: "user", content: content.text });
        else if (row.role === "yongi" && content.type === "say") turns.push({ role: "assistant", content: content.text });
        if (turns.length >= this.config.llm.historyTurns) break;
      }
      const last = rows.at(-1);
      if (rows.length < HISTORY_PAGE || last === undefined) break;
      cursor = last.id;
    }
    return turns.reverse();
  }

  /** 끊긴 연결이 `Last-Event-ID`로 이어받을 때 그 뒤의 저장된 사건 (사용자 말은 제외, 용이 쪽 사건만). */
  async replayAfter(userId: string, lastEventId: string): Promise<StreamItem[]> {
    const rows = await this.repo.after(userId, mustBeEventId(lastEventId, "Last-Event-ID"), HISTORY_SINCE_LIMIT);
    const items: StreamItem[] = [];
    for (const row of rows) {
      if (row.role !== "yongi") continue;
      items.push({ eventId: row.id, event: ChatEventSchema.parse(row.contentJson) });
    }
    return items;
  }

  /** 다른 모듈(errand-actions 등)이 낸 대화 사건을 저장하고 스트림에 보낸다 (그 모듈은 chat을 import할 수 없다). */
  @OnEvent(EVENTS.chatPublish)
  async onChatPublish(event: ChatPublishEvent): Promise<void> {
    await this.publish(event.userId, event.event);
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
