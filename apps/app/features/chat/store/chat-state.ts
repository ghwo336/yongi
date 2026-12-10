import type { ActivityKind, ChatHistoryItem, ChatPhotoView, StoredChatEvent, SuggestionView } from "@yongi/shared";

/** 내 말에 붙은 사진 하나. `url`은 기기 안 사본(방금 보낸 것)이거나 서명 주소, `null`은 보관 기간이 지남 (Y-35). */
export type ChatItemPhoto = ChatPhotoView;

/**
 * 대화 캐시 한 곳 (structure.md "카드 상태는 대화 캐시 하나에서"): 목록, 입력 중인 용이 말(draft), 카드 수명
 * (살아 있음, 씀, 지남, conversation.md "카드 수명"), 진행 중 버튼(busy), 보류 중인 새 카드, 서명 취소 표시.
 * 카드 컨테이너는 이 상태를 읽기만 한다 (`cardLife`). 항목은 오래된 것부터. 확정된 항목은 eventId(UUID v7, 시간순) 순서. 아직 서버가 받았는지 모르는 내 말(pending)은
 * 보낼 때 마지막으로 받은 eventId(anchor) 바로 뒤에 둔다: 그 뒤에 온 용이 말이 내 말풍선 앞으로 끼어들지 않는다.
 */
export type ChatItem =
  | { kind: "user"; key: string; eventId?: string; clientMessageId?: string; text: string; pending: boolean; failed: boolean; /** 답 쪽 줄 (DR-90, DR-94): 멈췄어요, 답을 받지 못했어요 · 다시 보내기, 같은 거절(fix)이면 이유 + 고쳐 쓰기. 보내기 실패(failed)와 따로다 (끼어들기, 고르는 줄은 이 줄이 없다) */ note?: "stopped" | "failed" | "fix" | "closed"; /** 서버가 error 사건으로 알린 실패 코드 (보이지 않는다, 진단용) */ noteCode?: string; /** note가 fix일 때 서버가 준 거절 이유 코드 (shared ChatRejectReason, 문구를 고른다) */ noteReason?: string; anchor?: string; interjected?: true; /** 상대 물음(`peer_question`의 questionId)에 하는 답이다 (DR-102): 그 인용 카드의 "전했어요"를 이 말로 정한다 */ replyTo?: string; /** 보낸 때 (크게 보기의 "보낸 때") */ atMs?: number; photos?: ChatItemPhoto[] }
  /** `latestEventId`: 같은 자리에서 바뀐 진행 카드(live_card)가 마지막으로 받은 사건 (순서는 처음 eventId, 멱등은 둘 다) */
  | { kind: "event"; key: string; eventId: string; latestEventId?: string; event: StoredChatEvent }
  /** 버튼 응답(`blocked`, `new_card`)으로 앱이 대화에 넣은 카드. 같은 카드가 스트림이나 기록으로 오면 그것으로 바뀐다 */
  | { kind: "local"; key: string; eventId?: undefined; anchor?: string; event: StoredChatEvent };

/** 카드 하나의 눌림 기록. 수명은 이 기록과 목록 순서로 `cardLife`가 정한다. */
/** `notice`: 눌렀더니 서버가 이유를 알려 카드 아래 한 줄로 보이는 것 (not_handed = 건네기 전에 받았어, MARKET_DEAL_NOT_HANDED, DR-106). 같은 심부름의 새 진행 카드가 오면 지운다 */
export type CardUse = { pressedLabel?: string; used?: boolean; expired?: boolean; notice?: "not_handed" };
export type CardBusy = { key: string; errandId: string; button: string };
export type HeldEvent = { eventId: string; event: StoredChatEvent };

export type ChatState = {
  items: ChatItem[];
  /** 지금까지 받은 가장 큰 eventId. Last-Event-ID와 `since`가 이 값을 쓴다. */
  lastEventId?: string;
  /** 토큰으로 오는 중인 용이 말 (저장되기 전). */
  draft: string;
  /**
   * 지금 답을 쓰는 중인 말 하나 (DR-90, 이 요청의 응답이 끝나면 지운다). `activity`는 서버가 알린 지금 하는 일 (토큰이나 저장된 사건이 오면 지운다).
   * `seq`는 이 응답에서 사건(token, activity, 저장된 사건)이 올 때마다 하나 늘어난다: 컨테이너의 8초 둘째 줄 타이머가 이것이 바뀌면 다시 센다.
   */
  reply?: { clientMessageId: string; activity?: ActivityKind; seq: number };
  /** 카드 키별 눌림 기록 */
  cards: Record<string, CardUse>;
  /** 진행 중인 버튼 하나 (서버나 파우치를 부르는 종류만). 같은 심부름의 새 카드는 그동안 보류 */
  busy?: CardBusy;
  held: HeldEvent[];
  /** 파우치에서 취소하고 돌아온 심부름 (그 카드 버튼 아래 한 줄). 다시 누르면 지운다 */
  signCancelled: Record<string, true>;
  /** 위로 넘길 때 쓰는 커서 (`GET /chat/history?cursor`). 없고 `olderDone`도 아니면 아직 모른다. */
  olderCursor?: string;
  /** 더 오래된 기록이 없다 */
  olderDone?: true;
  localSeq: number;
};

export const emptyChatState: ChatState = { items: [], draft: "", cards: {}, held: [], signCancelled: {}, localSeq: 0 };

/** 카드로 세는 사건 (같은 심부름의 새 카드가 오면 옛 카드가 지남이 되는 쪽) */
type CardEvent = Extract<StoredChatEvent, { type: "confirm_card" | "blocked" }>;
export function isCardEvent(event: StoredChatEvent): event is CardEvent {
  return event.type === "confirm_card" || event.type === "blocked";
}
export function errandIdOf(event: StoredChatEvent): string | undefined {
  return event.type === "confirm_card" ? event.card.errandId : "errandId" in event ? event.errandId : undefined;
}

export type ChatAction =
  | { type: "history"; messages: ChatHistoryItem[] }
  /** 처음 받은 가장 최근 쪽의 `nextCursor`. 이미 커서를 알면(옛 쪽을 가져온 뒤 다시 읽음) 바꾸지 않는다 */
  | { type: "olderInit"; nextCursor?: string }
  /** 위로 넘겨 받은 더 오래된 쪽: 합치고 커서를 옮긴다 (`nextCursor`가 없으면 끝) */
  | { type: "olderPage"; messages: ChatHistoryItem[]; nextCursor?: string }
  | { type: "event"; eventId: string; event: StoredChatEvent }
  | { type: "userConfirmed"; eventId: string; text: string; clientMessageId?: string; interjected?: boolean; atMs?: number; photos?: ChatItemPhoto[]; replyTo?: string; /** 기록에서 온 말이 사람이 멈춘 말이다 (DR-94): 내 말풍선 아래 "멈췄어요"를 다시 열어도 남긴다 */ stopped?: true }
  /** 사진 주소를 새로 받았다 (`GET /chat/photos/:id`, 서명 10분): 그 사진이 붙은 말 모두 */
  | { type: "photoUrl"; photoId: string; url: string }
  /** 고르는 줄(`pick`)의 answer가 닿았다: 보내는 중 표시를 푼다 */
  | { type: "sentOk"; clientMessageId: string }
  /** 앱을 열 때 읽은 제안 목록: 기록에 없는 것만 마지막 자리에 넣는다 */
  | { type: "suggestions"; suggestions: SuggestionView[] }
  /** 먼저 제안을 치웠다 ("괜찮아" 204): 그 카드를 목록에서 뺀다 */
  | { type: "removeSuggestion"; id: string }
  /** 통화 중인 용이에게 전했다 (204): 그 말풍선 아래 "전했어요" 줄 */
  | { type: "interjected"; clientMessageId: string }
  | { type: "userSent"; clientMessageId: string; text: string; atMs?: number; photos?: ChatItemPhoto[]; replyTo?: string }
  /** 상대 물음에 한 답이 닫혔거나 바뀐 물음이라 전해지지 못했다 (MARKET_QUESTION_CLOSED): 내 말풍선 아래 한 줄, 다시 보내기 없음 */
  | { type: "replyClosed"; clientMessageId: string }
  | { type: "sendFailed"; clientMessageId: string }
  /** 답을 쓰기 시작했다 (보내는 순간). 다시 보내기면 이전 줄(멈췄어요, 받지 못했어요)을 지운다 */
  | { type: "replyStart"; clientMessageId: string; /** 사진이 든 말이면 처음 하는 일이 photo (서버가 다른 일을 알리면 바뀐다) */ photo?: boolean }
  /** 서버가 지금 하는 일을 알렸다 (activity 사건) */
  | { type: "replyActivity"; kind: ActivityKind }
  /** 이 응답에서 저장된 사건(카드 등)이 왔다: 한 줄은 지우고 8초 타이머는 다시 센다 */
  | { type: "replyBeat" }
  /** 답이 끝났다 (say, done, 연결 끝) */
  | { type: "replyEnd"; clientMessageId: string }
  /** 멈췄다: 쓰던 글은 지우고 내 말풍선 아래 "멈췄어요". 이미 띄운 카드는 그대로 */
  | { type: "replyStopped"; clientMessageId: string }
  /** 답을 받지 못했다 (60초 사건 없음, 네트워크 실패): 내 말풍선 아래 "답을 받지 못했어요 · 다시 보내기" */
  | { type: "replyFailed"; clientMessageId: string; /** 서버가 error 사건으로 알린 코드 */ code?: string }
  /** 서버가 같은 말을 다시 보내도 같은 결과로 거절했다 (DR-94, 이유 코드): 내 말풍선 아래 이유 + "고쳐 쓰기" (다시 보내기 없음) */
  | { type: "replyRejected"; clientMessageId: string; reason: string }
  /** 고쳐 쓰기: 내 말풍선을 지운다 (글은 쓰는 쪽이 입력칸에 되돌린다). 서버가 받지 않은 (확정되지 않은) 말만 */
  | { type: "userRemoved"; clientMessageId: string }
  | { type: "draftToken"; text: string }
  | { type: "draftClear" }
  /** 버튼을 눌렀다. busy가 참이면 이 버튼이 진행 중 (다른 버튼은 비활성) */
  | { type: "pressed"; key: string; errandId: string; button: string; label: string; busy: boolean }
  /** 눌러서 시작한 일이 끝났다: used 씀, expired 지남(새 카드), live 그대로 살아 있음(실패, 서명 취소), keep 누른 글을 남기고 살아 있음(open) */
  /** 눌렀더니 서버가 이유를 알렸다 (카드는 그대로): 카드 아래 한 줄 */
  | { type: "cardNotice"; key: string; notice: "not_handed" }
  | { type: "pressEnd"; key: string; outcome: "used" | "expired" | "live" | "keep" }
  /** 응답으로 받은 카드를 대화에 넣는다 */
  | { type: "localCard"; event: StoredChatEvent }
  /** 같은 카드의 값이 바뀌었다 (주문 옵션 담기, DR-70): 그 심부름의 가장 최근 확인 카드를 같은 자리에서 새 카드로 바꾼다. 쓴 카드는 안 바꾼다(지나서 닫힌 카드는 바꾼다: 새 토큰이 왔으니 다시 산다), 새 카드를 쌓지 않는다 */
  | { type: "cardReplace"; card: Extract<StoredChatEvent, { type: "confirm_card" }>["card"] }
  /** 서명 창에서 돌아왔다: 취소면 그 심부름 카드가 살아 있고 한 줄, 끝났으면 누른 카드가 씀 */
  | { type: "signCancelled"; errandId: string }
  | { type: "signDone"; errandId: string }
  /** 서명 창 없이 닫혔다 (파우치가 바쁨, 서명 만료): 카드는 살아 있고 한 줄은 붙이지 않는다 (사용자가 취소한 것이 아니다) */
  | { type: "signAborted"; errandId: string };

const confirmed = (item: ChatItem): item is ChatItem & { eventId: string } => item.eventId !== undefined;
const anchorOf = (item: ChatItem): string | undefined => (item.kind === "event" ? undefined : item.anchor);

function bigger(a: string | undefined, b: string): string {
  return a === undefined || b > a ? b : a;
}

function normalize(items: ChatItem[]): ChatItem[] {
  const sure = items.filter(confirmed).sort((x, y) => (x.eventId < y.eventId ? -1 : x.eventId > y.eventId ? 1 : 0));
  const pending = items.filter((item) => !confirmed(item));
  const slot = (item: ChatItem): number => {
    const anchor = anchorOf(item);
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

const seen = (state: ChatState, eventId: string): boolean =>
  state.items.some((item) => item.eventId === eventId || (item.kind === "event" && item.latestEventId === eventId)) || state.held.some((held) => held.eventId === eventId);

function addConfirmed(state: ChatState, eventId: string, build: () => ChatItem, clientMessageId?: string, interjected?: boolean, photos?: ChatItemPhoto[], atMs?: number, stopped?: boolean): ChatState {
  if (seen(state, eventId)) return state;
  const lastEventId = bigger(state.lastEventId, eventId);
  // 내가 먼저 그린 말풍선은 clientMessageId로 맞춘다 (새로 쌓지 않고 그 자리를 확정한다)
  if (clientMessageId !== undefined) {
    const index = state.items.findIndex((item) => item.kind === "user" && item.clientMessageId === clientMessageId && item.eventId === undefined);
    const mine = state.items[index];
    if (mine && mine.kind === "user") {
      const items = [...state.items];
      // 방금 보낸 사진은 기기 안 사본을 그대로 쓴다 (그림이 바뀌며 깜박이지 않게). 없으면 서버가 준 것
      const keptPhotos = mine.photos ?? photos;
      const keptAt = mine.atMs ?? atMs;
      items[index] = { ...mine, key: eventId, eventId, pending: false, failed: false, ...(stopped === true && mine.note === undefined ? { note: "stopped" as const } : {}), ...(interjected === true || mine.interjected === true ? { interjected: true as const } : {}), ...(keptPhotos !== undefined ? { photos: keptPhotos } : {}), ...(keptAt !== undefined ? { atMs: keptAt } : {}) };
      return { ...state, items: normalize(items), lastEventId };
    }
  }
  return { ...state, items: normalize([...state.items, build()]), lastEventId };
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "history":
      return action.messages.reduce<ChatState>((acc, message) => chatReducer(acc, historyToAction(message)), state);
    case "olderInit":
      if (state.olderCursor !== undefined || state.olderDone === true) return state;
      return action.nextCursor !== undefined ? { ...state, olderCursor: action.nextCursor } : { ...state, olderDone: true };
    case "olderPage": {
      const merged = action.messages.reduce<ChatState>((acc, message) => chatReducer(acc, historyToAction(message)), state);
      const next: ChatState = { ...merged };
      delete next.olderCursor;
      return action.nextCursor !== undefined ? { ...next, olderCursor: action.nextCursor } : { ...next, olderDone: true };
    }
    case "event":
      return addEvent(state, action.eventId, action.event);
    case "userConfirmed":
      return addConfirmed(
        state,
        action.eventId,
        () => ({
          kind: "user",
          key: action.eventId,
          eventId: action.eventId,
          ...(action.clientMessageId !== undefined ? { clientMessageId: action.clientMessageId } : {}),
          text: action.text,
          pending: false,
          failed: false,
          ...(action.interjected === true ? { interjected: true as const } : {}),
          ...(action.photos !== undefined ? { photos: action.photos } : {}),
          ...(action.atMs !== undefined ? { atMs: action.atMs } : {}),
          ...(action.stopped === true ? { note: "stopped" as const } : {}),
          ...(action.replyTo !== undefined ? { replyTo: action.replyTo } : {}),
        }),
        action.clientMessageId,
        action.interjected,
        action.photos,
        action.atMs,
        action.stopped,
      );
    case "photoUrl":
      return {
        ...state,
        items: state.items.map((item) =>
          item.kind === "user" && item.photos?.some((photo) => photo.id === action.photoId) ? { ...item, photos: item.photos.map((photo) => (photo.id === action.photoId ? { ...photo, url: action.url } : photo)) } : item,
        ),
      };
    case "suggestions": {
      const known = new Set(state.items.flatMap((item) => (item.kind !== "user" && item.event.type === "suggestion" ? [item.event.suggestion.id] : [])));
      const fresh = action.suggestions.filter((suggestion) => !known.has(suggestion.id));
      if (fresh.length === 0) return state;
      let seq = state.localSeq;
      const added: ChatItem[] = fresh.map((suggestion) => {
        seq += 1;
        return { kind: "local", key: "local:" + String(seq), event: { type: "suggestion", suggestion }, ...(state.lastEventId !== undefined ? { anchor: state.lastEventId } : {}) };
      });
      return { ...state, localSeq: seq, items: normalize([...state.items, ...added]) };
    }
    case "removeSuggestion": {
      const gone = state.items.filter((item) => item.kind !== "user" && item.event.type === "suggestion" && item.event.suggestion.id === action.id);
      if (gone.length === 0) return state;
      return { ...state, items: state.items.filter((item) => !gone.includes(item)) };
    }
    case "sentOk":
      return { ...state, items: state.items.map((item) => (item.kind === "user" && item.clientMessageId === action.clientMessageId && item.eventId === undefined ? { ...item, pending: false, failed: false } : item)) };
    case "interjected":
      return {
        ...state,
        items: state.items.map((item) =>
          item.kind === "user" && item.clientMessageId === action.clientMessageId ? { ...item, pending: false, failed: false, interjected: true as const } : item,
        ),
      };
    case "userSent": {
      const existing = state.items.findIndex((item) => item.kind === "user" && item.clientMessageId === action.clientMessageId);
      if (existing !== -1) {
        // 같은 clientMessageId로 다시 보냄 (네트워크 오류 뒤): 새 말풍선 없이 그 말풍선이 다시 보내는 중이 된다
        const items = [...state.items];
        const mine = items[existing];
        if (mine && mine.kind === "user" && mine.eventId === undefined) {
          // 상대 물음에 하는 답은 답 쓰기 시작(replyStart)이 없어서 이전 줄(받지 못했어요)을 여기서 지운다
          const { note: _note, noteCode: _code, noteReason: _reason, ...rest } = mine;
          items[existing] = { ...(action.replyTo !== undefined ? rest : mine), pending: true, failed: false };
        }
        return { ...state, items };
      }
      const item: ChatItem = {
        kind: "user",
        key: "pending:" + action.clientMessageId,
        clientMessageId: action.clientMessageId,
        text: action.text,
        pending: true,
        failed: false,
        ...(action.atMs !== undefined ? { atMs: action.atMs } : {}),
        ...(action.photos !== undefined ? { photos: action.photos } : {}),
        ...(action.replyTo !== undefined ? { replyTo: action.replyTo } : {}),
        ...(state.lastEventId !== undefined ? { anchor: state.lastEventId } : {}),
      };
      return { ...state, items: normalize([...state.items, item]) };
    }
    case "replyClosed":
      return {
        ...state,
        items: state.items.map((item) => (item.kind === "user" && item.clientMessageId === action.clientMessageId ? { ...item, pending: false, failed: false, note: "closed" as const } : item)),
      };
    case "sendFailed":
      return {
        ...state,
        items: state.items.map((item) => (item.kind === "user" && item.clientMessageId === action.clientMessageId && item.eventId === undefined ? { ...item, pending: false, failed: true } : item)),
      };
    case "pressed": {
      const cards = { ...state.cards, [action.key]: { ...state.cards[action.key], pressedLabel: action.label } };
      const signCancelled = { ...state.signCancelled };
      delete signCancelled[action.errandId];
      return { ...state, cards, signCancelled, ...(action.busy ? { busy: { key: action.key, errandId: action.errandId, button: action.button } } : {}) };
    }
    case "cardNotice":
      return { ...state, cards: { ...state.cards, [action.key]: { ...state.cards[action.key], notice: action.notice } } };
    case "pressEnd":
      return releaseBusy(endPress(state, action.key, action.outcome));
    case "localCard": {
      const key = "local:" + String(state.localSeq + 1);
      const item: ChatItem = { kind: "local", key, event: action.event, ...(state.lastEventId !== undefined ? { anchor: state.lastEventId } : {}) };
      return { ...state, localSeq: state.localSeq + 1, items: normalize([...state.items, item]) };
    }
    case "cardReplace": {
      const errandId = action.card.errandId;
      let at = -1;
      state.items.forEach((item, index) => {
        if (item.kind !== "user" && item.event.type === "confirm_card" && item.event.card.errandId === errandId) at = index;
      });
      const target = state.items[at];
      if (target === undefined || target.kind === "user" || cardLife(state, target.key).life === "used") return state;
      const items = state.items.map((item, index) => (index === at && item.kind !== "user" ? { ...item, event: { type: "confirm_card" as const, card: action.card } } : item));
      // 새 값의 카드이므로 옛 눌림 기록과 서명 취소 표시는 지운다 (새 확인 토큰이 왔다)
      const cards = { ...state.cards };
      delete cards[target.key];
      const signCancelled = { ...state.signCancelled };
      delete signCancelled[errandId];
      return { ...state, items, cards, signCancelled };
    }
    case "signCancelled": {
      const key = state.busy?.errandId === action.errandId ? state.busy.key : pressedCardKey(state, action.errandId);
      const ended = key === undefined ? state : endPress(state, key, "live");
      return releaseBusy({ ...ended, signCancelled: { ...ended.signCancelled, [action.errandId]: true } });
    }
    case "signAborted": {
      const key = state.busy?.errandId === action.errandId ? state.busy.key : pressedCardKey(state, action.errandId);
      return releaseBusy(key === undefined ? state : endPress(state, key, "live"));
    }
    case "signDone": {
      const key = state.busy?.errandId === action.errandId ? state.busy.key : pressedCardKey(state, action.errandId);
      return releaseBusy(key === undefined ? state : endPress(state, key, "used"));
    }
    case "replyStart": {
      const items = state.items.map((item) => {
        if (item.kind !== "user" || item.clientMessageId !== action.clientMessageId || item.note === undefined) return item;
        const { note: _note, noteCode: _code, noteReason: _reason, ...rest } = item;
        return rest;
      });
      return { ...state, items, draft: "", reply: { clientMessageId: action.clientMessageId, ...(action.photo === true ? { activity: "photo" as const } : {}), seq: 0 } };
    }
    case "replyActivity":
      return state.reply === undefined ? state : { ...state, reply: { clientMessageId: state.reply.clientMessageId, activity: action.kind, seq: state.reply.seq + 1 } };
    case "replyBeat":
      return state.reply === undefined ? state : { ...state, reply: { clientMessageId: state.reply.clientMessageId, seq: state.reply.seq + 1 } };
    case "replyEnd": {
      if (state.reply?.clientMessageId !== action.clientMessageId) return state;
      const { reply: _reply, ...rest } = state;
      return rest;
    }
    case "replyStopped":
    case "replyFailed": {
      const note = action.type === "replyStopped" ? ("stopped" as const) : ("failed" as const);
      // 내 말이 서버에 저장돼 확정된 뒤여도(eventId가 있다) 줄은 그 말 아래에 붙는다
      const items = state.items.map((item) => (item.kind === "user" && item.clientMessageId === action.clientMessageId ? { ...item, pending: false, failed: false, note, ...(action.type === "replyFailed" && action.code !== undefined ? { noteCode: action.code } : {}) } : item));
      const { reply, ...rest } = state;
      const own = reply?.clientMessageId === action.clientMessageId;
      return { ...(own ? rest : state), items, draft: own ? "" : state.draft };
    }
    case "replyRejected": {
      const items = state.items.map((item) => (item.kind === "user" && item.clientMessageId === action.clientMessageId ? { ...item, pending: false, failed: false, note: "fix" as const, noteReason: action.reason } : item));
      const { reply, ...rest } = state;
      const own = reply?.clientMessageId === action.clientMessageId;
      return { ...(own ? rest : state), items, draft: own ? "" : state.draft };
    }
    case "userRemoved":
      // 서버가 받지 않은 말만 지운다 (확정된 말은 기록에 남아 있어 지워도 다시 온다)
      return { ...state, items: state.items.filter((item) => !(item.kind === "user" && item.clientMessageId === action.clientMessageId && item.eventId === undefined)) };
    case "draftToken":
      return { ...state, draft: state.draft + action.text, ...(state.reply !== undefined ? { reply: { clientMessageId: state.reply.clientMessageId, seq: state.reply.seq + 1 } } : {}) };
    case "draftClear":
      return state.draft === "" ? state : { ...state, draft: "" };
  }
}

/** 사건 하나를 목록에 넣는다. 진행 카드는 같은 심부름이면 그 자리에서 바뀌고, 응답으로 먼저 넣은 같은 카드는 이것으로 바뀐다. */
function addEvent(state: ChatState, eventId: string, event: StoredChatEvent): ChatState {
  if (seen(state, eventId)) return state;
  const errandId = errandIdOf(event);
  // 같은 심부름의 카드 버튼이 진행 중이면 새 카드는 응답이 올 때까지 보류 (conversation.md "카드 수명")
  if (isCardEvent(event) && state.busy !== undefined && state.busy.errandId === errandId) {
    return { ...state, held: [...state.held, { eventId, event }], lastEventId: bigger(state.lastEventId, eventId) };
  }
  // 중고 접힌 줄(itemKey가 있는 진행 카드, DR-98)은 제자리에서 바꾸지 않고 새 사건으로 쌓는다: 같은 물건의 옛 줄을 빼고 맨 아래에 그리는 것은 그리는 쪽이 한다 (market-fold.ts)
  if (event.type === "live_card" && event.live.itemKey === undefined) {
    const index = state.items.findIndex((item) => item.kind !== "user" && item.event.type === "live_card" && item.event.live.itemKey === undefined && item.event.live.errandId === event.live.errandId);
    const same = state.items[index];
    if (same && same.kind !== "user") {
      // 위로 넘겨 받은 옛 쪽의 같은 심부름 진행 카드가 더 새로운 것을 덮지 않는다 (진행 중이 다녀옴 위에 되살아나지 않게)
      if (same.kind === "event" && eventId <= (same.latestEventId ?? same.eventId)) return state;
      const items = [...state.items];
      items[index] = same.kind === "event" ? { ...same, event, latestEventId: eventId } : { kind: "event", key: eventId, eventId, event };
      // 새 진행 카드(예: 판매자가 건넸어를 눌러 받았어 차례가 된 카드)가 오면 옛 카드 아래 이유 줄은 지운다 (DR-106)
      const cards = { ...state.cards };
      for (const key of Object.keys(cards)) {
        const use = cards[key];
        if (use?.notice !== undefined && key.startsWith("live:" + event.live.errandId + ":")) {
          const { notice: _gone, ...rest } = use;
          cards[key] = rest;
        }
      }
      return { ...state, items: normalize(items), cards, lastEventId: bigger(state.lastEventId, eventId) };
    }
  }
  // 심부름이 취소로 끝났다(예: 회차를 안 눌러 저절로 건너뜀): 그 심부름의 아직 안 쓴 카드는 지남 (서버가 정한 만료, CardStates 보드)
  if (event.type === "errand" && event.errand.status === "cancelled") {
    const cards = { ...state.cards };
    for (const item of state.items) {
      if (item.kind === "user" || !isCardEvent(item.event) || errandIdOf(item.event) !== event.errand.id) continue;
      if (cards[item.key]?.used === true) continue;
      cards[item.key] = { ...cards[item.key], expired: true };
      const use = cards[item.key];
      if (use) delete use.pressedLabel;
    }
    return addConfirmed({ ...state, cards }, eventId, () => ({ kind: "event", key: eventId, eventId, event }));
  }
  let base = state;
  if (isCardEvent(event)) {
    // 응답으로 먼저 넣은 같은 카드는 심부름과 확인 토큰이 같은 것 (글 전체 비교는 서버가 문구를 다듬으면 어긋난다)
    base = { ...state, items: state.items.filter((item) => !(item.kind === "local" && isCardEvent(item.event) && sameServerCard(item.event, event))) };
  }
  return addConfirmed(base, eventId, () => ({ kind: "event", key: eventId, eventId, event }));
}

function sameServerCard(local: CardEvent, published: CardEvent): boolean {
  return (
    local.type === published.type &&
    errandIdOf(local) === errandIdOf(published) &&
    local.card.consentToken === published.card.consentToken &&
    local.card.variant === published.card.variant &&
    (local.type !== "blocked" || (published.type === "blocked" && local.code === published.code))
  );
}

function endPress(state: ChatState, key: string, outcome: "used" | "expired" | "live" | "keep"): ChatState {
  const use = { ...state.cards[key] };
  if (outcome === "used") use.used = true;
  if (outcome === "expired") {
    use.expired = true;
    delete use.pressedLabel;
  }
  if (outcome === "live") delete use.pressedLabel;
  return { ...state, cards: { ...state.cards, [key]: use } };
}

/** 진행 중인 버튼을 풀고, 그동안 보류한 새 카드를 그린다 */
function releaseBusy(state: ChatState): ChatState {
  if (state.busy === undefined && state.held.length === 0) return state;
  const { busy: _busy, ...rest } = state;
  return state.held.reduce<ChatState>((acc, held) => addEvent(acc, held.eventId, held.event), { ...rest, held: [] });
}

/** 눌렀지만 아직 씀이 아닌, 그 심부름의 가장 최근 카드 (서명 창을 다녀온 카드) */
function pressedCardKey(state: ChatState, errandId: string): string | undefined {
  for (let i = state.items.length - 1; i >= 0; i -= 1) {
    const item = state.items[i];
    if (!item || item.kind === "user" || !isCardEvent(item.event) || errandIdOf(item.event) !== errandId) continue;
    const use = state.cards[item.key];
    if (use?.pressedLabel !== undefined && use.used !== true) return item.key;
  }
  return undefined;
}

export type CardLife = { life: "live" | "used" | "expired"; pressedLabel?: string; signCancelled: boolean; busyButton?: string; otherBusy: boolean };

/**
 * 카드 하나의 수명 (conversation.md "카드 수명"): 씀(눌러서 결과가 남), 지남(만료 뒤 눌러 새 카드가 옴, 또는 같은 심부름의 새 카드가 옴),
 * 그 밖에는 살아 있음. 새 카드가 왔을 때 옛 카드를 눌러 둔 적이 있으면 지남이 아니라 씀(누른 글). 만료는 서버가 정하고 앱은 시간으로 끄지 않는다.
 */
export function cardLife(state: ChatState, key: string): CardLife {
  const use = state.cards[key] ?? {};
  const index = state.items.findIndex((item) => item.key === key);
  const item = state.items[index];
  const errandId = item && item.kind !== "user" ? errandIdOf(item.event) : undefined;
  // 같은 심부름의 새 카드가 오면 옛 카드는 지남. 단 통화 중 물음(`questionId`)은 물음마다 따로 산다 (물음이 여럿일 때 앞 물음을 지나게 하지 않는다)
  const questionOf = (event: StoredChatEvent): string | undefined => {
    if (!isCardEvent(event)) return undefined;
    const action = event.card.primary?.action;
    return action?.do === "answer" ? action.questionId : undefined;
  };
  const mine = item && item.kind !== "user" ? questionOf(item.event) : undefined;
  const superseded =
    errandId !== undefined &&
    state.items.slice(index + 1).some((later) => later.kind !== "user" && isCardEvent(later.event) && errandIdOf(later.event) === errandId && !(mine !== undefined && questionOf(later.event) !== undefined && questionOf(later.event) !== mine));
  let life: CardLife["life"] = "live";
  if (use.used === true) life = "used";
  else if (superseded) life = use.pressedLabel !== undefined ? "used" : "expired";
  else if (use.expired === true) life = "expired";
  const busyHere = state.busy?.key === key;
  return {
    life,
    ...(use.pressedLabel !== undefined ? { pressedLabel: use.pressedLabel } : {}),
    signCancelled: errandId !== undefined && state.signCancelled[errandId] === true && life === "live",
    ...(busyHere && state.busy ? { busyButton: state.busy.button } : {}),
    otherBusy: state.busy !== undefined && !busyHere,
  };
}

/** 기록의 원소 하나를 같은 리듀서 길로 넣는다 (사용자 말은 userConfirmed, 나머지는 event). */
function historyToAction(message: ChatHistoryItem): ChatAction {
  const { event } = message;
  if (event.type === "user") {
    return { type: "userConfirmed", eventId: message.eventId, text: event.text, ...(event.clientMessageId !== undefined ? { clientMessageId: event.clientMessageId } : {}), ...(event.via === "interject" ? { interjected: true } : {}), atMs: message.atMs, ...(event.photos !== undefined ? { photos: event.photos } : {}), ...(event.stopped === true ? { stopped: true as const } : {}), ...(event.replyTo !== undefined ? { replyTo: event.replyTo } : {}) };
  }
  return { type: "event", eventId: message.eventId, event };
}

/**
 * 답을 전한 상대 물음의 id들 (DR-102): 내 말 중 `replyTo`가 있고, 아직 보내는 중이 아니고 실패하지 않은(줄이 붙지 않은) 것.
 * 인용 카드의 "답을 상대에게 전했어요"는 이것으로 정한다: 기록에서 온 말도 같으니 다시 열어도 남는다.
 */
export function answeredQuestionIds(state: ChatState): Set<string> {
  const ids = new Set<string>();
  for (const item of state.items) {
    if (item.kind === "user" && item.replyTo !== undefined && !item.pending && !item.failed && item.note === undefined) ids.add(item.replyTo);
  }
  return ids;
}

/**
 * 닫힌 물음에 답을 보냈다가 거절당한 물음의 id들 (DR-105, MARKET_QUESTION_CLOSED): 내 말에 `replyTo`와 note "closed"가 붙은 것.
 * 이 세션 안에서 인용 카드를 바로 closed 모양으로 바꾸는 데 쓴다 (다시 열면 서버가 물음 상태를 closed로 준다).
 */
export function closedQuestionIds(state: ChatState): Set<string> {
  const ids = new Set<string>();
  for (const item of state.items) {
    if (item.kind === "user" && item.replyTo !== undefined && item.note === "closed") ids.add(item.replyTo);
  }
  return ids;
}
