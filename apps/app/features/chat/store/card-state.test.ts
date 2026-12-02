import type { ConfirmCard, StoredChatEvent } from "@yongi/shared";
import { cardLife, chatReducer, emptyChatState } from "./chat-state";
import type { ChatAction, ChatState } from "./chat-state";

const card = (errandId: string, token = "t"): ConfirmCard => ({
  errandId,
  action: "pay",
  variant: "pay",
  say: "다녀올까용?",
  lines: [],
  notes: [],
  primary: { label: "다녀와", action: { do: "confirm" } },
  consentToken: token,
});
const confirmEvent = (errandId: string, token = "t"): StoredChatEvent => ({ type: "confirm_card", card: card(errandId, token) });
const live = (errandId: string, state: "paying" | "waiting" | "done", title: string): StoredChatEvent => ({ type: "live_card", live: { errandId, state, icon: "order", title } });
const run = (actions: ChatAction[], from: ChatState = emptyChatState): ChatState => actions.reduce(chatReducer, from);
const ev = (eventId: string, event: StoredChatEvent): ChatAction => ({ type: "event", eventId, event });

describe("카드 수명 (conversation.md)", () => {
  it("새로 온 카드는 살아 있다", () => {
    const state = run([ev("e1", confirmEvent("a"))]);
    expect(cardLife(state, "e1")).toMatchObject({ life: "live", signCancelled: false, otherBusy: false });
  });

  it("같은 심부름의 새 카드가 오면 누르지 않은 옛 카드는 지남, 누른 옛 카드는 씀(누른 글)", () => {
    let state = run([ev("e1", confirmEvent("a")), ev("e2", confirmEvent("b")), ev("e3", confirmEvent("a", "t2"))]);
    expect(cardLife(state, "e1").life).toBe("expired");
    expect(cardLife(state, "e2").life).toBe("live"); // 다른 심부름은 그대로
    expect(cardLife(state, "e3").life).toBe("live");
    state = run([ev("e1", confirmEvent("a")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "지갑 채우기", busy: false }, ev("e2", confirmEvent("a", "t2"))]);
    expect(cardLife(state, "e1")).toMatchObject({ life: "used", pressedLabel: "지갑 채우기" });
  });

  it("누르면 그 버튼만 busy, 같은 카드 다른 버튼과 다른 카드는 비활성 쪽, 끝나면 푼다", () => {
    let state = run([ev("e1", confirmEvent("a")), ev("e2", confirmEvent("b")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "다녀와", busy: true }]);
    expect(cardLife(state, "e1").busyButton).toBe("primary");
    expect(cardLife(state, "e2").otherBusy).toBe(true);
    state = chatReducer(state, { type: "pressEnd", key: "e1", outcome: "used" });
    expect(cardLife(state, "e1")).toMatchObject({ life: "used", pressedLabel: "다녀와" });
    expect(cardLife(state, "e2").otherBusy).toBe(false);
  });

  it("진행 중에 같은 심부름의 새 카드가 오면 보류했다가 버튼이 끝난 뒤에 그린다", () => {
    let state = run([ev("e1", confirmEvent("a")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "다녀와", busy: true }, ev("e2", confirmEvent("a", "t2"))]);
    expect(state.items).toHaveLength(1);
    expect(state.held).toHaveLength(1);
    state = chatReducer(state, { type: "pressEnd", key: "e1", outcome: "live" });
    expect(state.items).toHaveLength(2);
    expect(state.held).toHaveLength(0);
    expect(cardLife(state, "e1").life).toBe("expired");
  });

  it("보류 중인 사건이 다시 와도 한 번만", () => {
    const state = run([ev("e1", confirmEvent("a")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "x", busy: true }, ev("e2", confirmEvent("a", "t2")), ev("e2", confirmEvent("a", "t2"))]);
    expect(state.held).toHaveLength(1);
  });

  it("만료(new_card) 응답: 옛 카드는 지남이고 누른 글을 지운다", () => {
    let state = run([ev("e1", confirmEvent("a")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "다녀와", busy: true }]);
    state = run([{ type: "localCard", event: confirmEvent("a", "t2") }, { type: "pressEnd", key: "e1", outcome: "expired" }], state);
    expect(cardLife(state, "e1")).toMatchObject({ life: "expired" });
    expect(cardLife(state, "e1").pressedLabel).toBeUndefined();
    expect(cardLife(state, state.items[1]?.key ?? "").life).toBe("live");
  });

  it("서명 취소: 카드는 살아 있고 한 줄, 다시 누르면 지운다. 서명 끝: 누른 카드가 씀", () => {
    let state = run([ev("e1", confirmEvent("a")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "다녀와", busy: true }, { type: "signCancelled", errandId: "a" }]);
    expect(cardLife(state, "e1")).toMatchObject({ life: "live", signCancelled: true });
    expect(state.busy).toBeUndefined();
    state = chatReducer(state, { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "다녀와", busy: true });
    expect(cardLife(state, "e1").signCancelled).toBe(false);
    state = chatReducer(state, { type: "signDone", errandId: "a" });
    expect(cardLife(state, "e1")).toMatchObject({ life: "used", pressedLabel: "다녀와" });
    expect(state.busy).toBeUndefined();
  });

  it("서명 창 없이 닫힘(abort): 한 줄 없이 살아 있다", () => {
    const state = run([ev("e1", confirmEvent("a")), { type: "pressed", key: "e1", errandId: "a", button: "primary", label: "다녀와", busy: true }, { type: "signAborted", errandId: "a" }]);
    expect(cardLife(state, "e1")).toMatchObject({ life: "live", signCancelled: false });
  });

  it("응답으로 넣은 카드는 같은 카드가 스트림으로 오면 하나로 합친다", () => {
    let state = run([{ type: "localCard", event: confirmEvent("a", "t9") }]);
    expect(state.items[0]?.kind).toBe("local");
    state = chatReducer(state, ev("e5", confirmEvent("a", "t9")));
    expect(state.items).toHaveLength(1);
    expect(state.items[0]?.kind).toBe("event");
  });
});

describe("응답 카드와 스트림 카드 맞추기 (심부름과 확인 토큰)", () => {
  it("서버가 글을 다듬어 줘도 같은 토큰이면 하나로 합친다", () => {
    let state = run([{ type: "localCard", event: confirmEvent("a", "t9") }]);
    const published = confirmEvent("a", "t9");
    if (published.type === "confirm_card") published.card = { ...published.card, say: "다듬은 말" };
    state = chatReducer(state, ev("e5", published));
    expect(state.items).toHaveLength(1);
    expect(state.items[0]?.kind).toBe("event");
  });

  it("토큰이 다르면 다른 카드다", () => {
    let state = run([{ type: "localCard", event: confirmEvent("a", "t9") }]);
    state = chatReducer(state, ev("e5", confirmEvent("a", "t10")));
    expect(state.items).toHaveLength(2);
  });
});

describe("진행 카드는 그 자리에서 바뀐다", () => {
  it("같은 심부름의 live_card는 새로 쌓지 않고 처음 자리에서 바뀌며, 같은 사건은 한 번", () => {
    let state = run([ev("e1", { type: "say", messageId: "m", text: "a" }), ev("e2", live("a", "paying", "가는 중")), ev("e3", { type: "say", messageId: "n", text: "b" }), ev("e4", live("a", "done", "도착"))]);
    expect(state.items.map((i) => i.key)).toEqual(["e1", "e2", "e3"]);
    const second = state.items[1];
    expect(second && second.kind === "event" && second.event.type === "live_card" && second.event.live.title).toBe("도착");
    expect(state.lastEventId).toBe("e4");
    state = chatReducer(state, ev("e4", live("a", "done", "도착")));
    expect(state.items).toHaveLength(3);
  });

  it("다른 심부름의 진행 카드는 따로", () => {
    const state = run([ev("e1", live("a", "paying", "A")), ev("e2", live("b", "paying", "B"))]);
    expect(state.items).toHaveLength(2);
  });
});

describe("내 말풍선 (고르기, 끼어들기)", () => {
  it("pick의 말풍선은 보내기와 같은 길: 같은 clientMessageId로 다시 누르면 하나, 닿으면 보내는 중 표시를 푼다", () => {
    let state = run([{ type: "userSent", clientMessageId: "pick:e1:s1", text: "강남 화로로 해 줘" }, { type: "sendFailed", clientMessageId: "pick:e1:s1" }]);
    expect(state.items[0]).toMatchObject({ kind: "user", failed: true });
    state = run([{ type: "userSent", clientMessageId: "pick:e1:s1", text: "강남 화로로 해 줘" }, { type: "sentOk", clientMessageId: "pick:e1:s1" }], state);
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({ pending: false, failed: false });
  });

  it("interjected는 보낸 말풍선에 전했어요 표시, 기록으로 확정돼도 남는다", () => {
    let state = run([{ type: "userSent", clientMessageId: "m1", text: "두 병" }, { type: "interjected", clientMessageId: "m1" }]);
    expect(state.items[0]).toMatchObject({ kind: "user", interjected: true, pending: false });
    state = chatReducer(state, { type: "userConfirmed", eventId: "e9", text: "두 병", clientMessageId: "m1" });
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({ eventId: "e9", interjected: true });
  });
});
