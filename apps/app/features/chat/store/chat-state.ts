import type { ChatHistoryItem, StoredChatEvent } from "@yongi/shared";

/**
 * 대화 캐시 한 곳 (structure.md "카드 상태는 대화 캐시 하나에서"). 1a는 목록과 입력 중인 용이 말(draft)만 다룬다.
 * 카드 수명(살아 있음, 씀, 지남), busyKey, 보류 카드는 카드 컨테이너와 함께 1b에서 이 리듀서에 더한다.
 * 항목은 오래된 것부터. 확정된 항목은 eventId(UUID v7, 시간순) 순서. 아직 서버가 받았는지 모르는 내 말(pending)은
 * 보낼 때 마지막으로 받은 eventId(anchor) 바로 뒤에 둔다: 그 뒤에 온 용이 말이 내 말풍선 앞으로 끼어들지 않는다.
 */
export type ChatItem =
  | { kind: "user"; key: string; eventId?: string; clientMessageId?: string; text: string; pending: boolean; failed: boolean; anchor?: string }
  | { kind: "event"; key: string; eventId: string; event: StoredChatEvent };

export type ChatState = {
  items: ChatItem[];
  /** 지금까지 받은 가장 큰 eventId. Last-Event-ID와 `since`가 이 값을 쓴다. */
  lastEventId?: string;
  /** 토큰으로 오는 중인 용이 말 (저장되기 전). */
  draft: string;
};

export const emptyChatState: ChatState = { items: [], draft: "" };

export type ChatAction =
  | { type: "history"; messages: ChatHistoryItem[] }
  | { type: "event"; eventId: string; event: StoredChatEvent }
  | { type: "userConfirmed"; eventId: string; text: string; clientMessageId?: string }
  | { type: "userSent"; clientMessageId: string; text: string }
  | { type: "sendFailed"; clientMessageId: string }
  | { type: "draftToken"; text: string }
  | { type: "draftClear" };

const confirmed = (item: ChatItem): item is ChatItem & { eventId: string } => item.eventId !== undefined;

function bigger(a: string | undefined, b: string): string {
  return a === undefined || b > a ? b : a;
}

function normalize(items: ChatItem[]): ChatItem[] {
  const sure = items.filter(confirmed).sort((x, y) => (x.eventId < y.eventId ? -1 : x.eventId > y.eventId ? 1 : 0));
  const pending = items.filter((item) => !confirmed(item));
  const slot = (item: ChatItem): number => {
    const anchor = item.kind === "user" ? item.anchor : undefined;
    return anchor === undefined ? 0 : sure.filter((other) => other.eventId <= anchor).length;
  };
  const slots = pending.map((item) => ({ item, at: slot(item) }));
  const out: ChatItem[] = [];
  for (let k = 0; k <= sure.length; k += 1) {
    for (const entry of slots) if (entry.at === k) out.push(entry.item);
    const next = sure[k];
    if (next) out.push(next);
  }
  return out;
}

function addConfirmed(state: ChatState, eventId: string, build: () => ChatItem, clientMessageId?: string): ChatState {
  if (state.items.some((item) => item.eventId === eventId)) return state;
  const lastEventId = bigger(state.lastEventId, eventId);
  // 내가 먼저 그린 말풍선은 clientMessageId로 맞춘다 (새로 쌓지 않고 그 자리를 확정한다)
  if (clientMessageId !== undefined) {
    const index = state.items.findIndex((item) => item.kind === "user" && item.clientMessageId === clientMessageId && item.eventId === undefined);
    const mine = state.items[index];
    if (mine && mine.kind === "user") {
      const items = [...state.items];
      items[index] = { ...mine, key: eventId, eventId, pending: false, failed: false };
      return { ...state, items: normalize(items), lastEventId };
    }
  }
  return { ...state, items: normalize([...state.items, build()]), lastEventId };
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "history":
      return action.messages.reduce<ChatState>((acc, message) => chatReducer(acc, historyToAction(message)), state);
    case "event":
      return addConfirmed(state, action.eventId, () => ({ kind: "event", key: action.eventId, eventId: action.eventId, event: action.event }));
    case "userConfirmed":
      return addConfirmed(
        state,
        action.eventId,
        () => ({ kind: "user", key: action.eventId, eventId: action.eventId, ...(action.clientMessageId !== undefined ? { clientMessageId: action.clientMessageId } : {}), text: action.text, pending: false, failed: false }),
        action.clientMessageId,
      );
    case "userSent": {
      const existing = state.items.findIndex((item) => item.kind === "user" && item.clientMessageId === action.clientMessageId);
      if (existing !== -1) {
        // 같은 clientMessageId로 다시 보냄 (네트워크 오류 뒤): 새 말풍선 없이 그 말풍선이 다시 보내는 중이 된다
        const items = [...state.items];
        const mine = items[existing];
        if (mine && mine.kind === "user" && mine.eventId === undefined) items[existing] = { ...mine, pending: true, failed: false };
        return { ...state, items };
      }
      const item: ChatItem = {
        kind: "user",
        key: "pending:" + action.clientMessageId,
        clientMessageId: action.clientMessageId,
        text: action.text,
        pending: true,
        failed: false,
        ...(state.lastEventId !== undefined ? { anchor: state.lastEventId } : {}),
      };
      return { ...state, items: normalize([...state.items, item]) };
    }
    case "sendFailed":
      return {
        ...state,
        items: state.items.map((item) => (item.kind === "user" && item.clientMessageId === action.clientMessageId && item.eventId === undefined ? { ...item, pending: false, failed: true } : item)),
      };
    case "draftToken":
      return { ...state, draft: state.draft + action.text };
    case "draftClear":
      return state.draft === "" ? state : { ...state, draft: "" };
  }
}

/** 기록의 원소 하나를 같은 리듀서 길로 넣는다 (사용자 말은 userConfirmed, 나머지는 event). */
function historyToAction(message: ChatHistoryItem): ChatAction {
  const { event } = message;
  if (event.type === "user") {
    return { type: "userConfirmed", eventId: message.eventId, text: event.text, ...(event.clientMessageId !== undefined ? { clientMessageId: event.clientMessageId } : {}) };
  }
  return { type: "event", eventId: message.eventId, event };
}
