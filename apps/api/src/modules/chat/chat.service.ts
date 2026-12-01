import { Inject, Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { ChatEvent, ChatHistoryItem, UserMessage } from "@yongi/shared";
import { AppError, ChatEventSchema, ChatHistoryItemSchema, UserMessageSchema } from "@yongi/shared";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { AgentService } from "../agent/agent.service";
import { CardsService } from "../cards/cards.service";
import { ChatStreamHub } from "./chat-stream.hub";
import type { StreamItem } from "./chat-stream.hub";
import { ChatRepository } from "./chat.repository";
import type { ChatRow } from "./chat.repository";

export const HISTORY_PAGE_SIZE = 50;
/** `since`로 메울 때 한 번에 주는 상한. */
export const HISTORY_SINCE_LIMIT = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mustBeEventId(value: string, field: string): string {
  if (!UUID.test(value)) throw new AppError("VALIDATION", field + "는 eventId여야 한다", { field });
  return value.toLowerCase();
}

function toItem(row: ChatRow): ChatHistoryItem {
  return ChatHistoryItemSchema.parse({ eventId: row.id, atMs: row.createdAt.getTime(), event: row.contentJson });
}

/**
 * 대화 메시지 저장, 기록, 스트림 (chat.md). 1a 뼈대: 기록과 연결 유지(스트림)는 실제로 있고, 사용자 말 받기(POST /chat/messages)와
 * 사건(errand.changed, call.event, suggestion.created)을 글로 바꿔 저장하는 일은 agent, cards가 채워진 뒤다.
 * 저장하는 사건은 모두 eventId(= chat_messages.id)를 가진다. token, done은 저장하지 않는다.
 */
@Injectable()
export class ChatService {
  constructor(
    @Inject(ChatRepository) private readonly repo: ChatRepository,
    @Inject(ChatStreamHub) private readonly hub: ChatStreamHub,
    // 아직 쓰지 않는 의존 (모듈 표: agent, cards)
    @Inject(AgentService) protected readonly agent: AgentService,
    @Inject(CardsService) protected readonly cards: CardsService,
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
    const event = ChatEventSchema.parse(rawEvent);
    if (event.type === "token" || event.type === "done") throw new AppError("INTERNAL", event.type + " 사건은 저장하지 않는다");
    const row = await this.repo.insert({ id: uuidv7(), userId, role: "yongi", contentJson: event, clientMessageId: null });
    if (row === undefined) throw new AppError("INTERNAL", "대화 사건을 저장하지 못했다");
    const item: StreamItem = { eventId: row.id, event };
    this.hub.publish(userId, item);
    return item;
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

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.removeAllOf(event.userId);
  }
}
