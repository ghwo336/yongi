import type { ChatHistoryItem, StoredChatEvent } from "@yongi/shared";
import { chatReducer, emptyChatState } from "./chat-state";
import type { ChatState } from "./chat-state";

const say = (messageId: string, text: string): StoredChatEvent => ({ type: "say", messageId, text });
const hist = (eventId: string, event: ChatHistoryItem["event"]): ChatHistoryItem => ({ eventId, atMs: 1, event });
const ids = (state: ChatState) => state.items.map((item) => item.eventId ?? item.key);

describe("대화 리듀서", () => {
  it("빈 기록은 빈 목록", () => {
    const state = chatReducer(emptyChatState, { type: "history", messages: [] });
    expect(state.items).toEqual([]);
    expect(state.lastEventId).toBeUndefined();
  });

  it("기록을 eventId 순으로 넣고 lastEventId를 가장 큰 값으로", () => {
    const state = chatReducer(emptyChatState, {
      type: "history",
      messages: [hist("e1", { type: "user", text: "안녕", clientMessageId: "c1" }), hist("e2", say("m1", "반가워용"))],
    });
    expect(ids(state)).toEqual(["e1", "e2"]);
    expect(state.lastEventId).toBe("e2");
  });

  it("옛 쪽: 처음 커서를 기억하고, 옛 쪽을 앞에 합치며 커서를 옮기고, 끝이면 끝 표시", () => {
    let state = chatReducer(emptyChatState, { type: "history", messages: [hist("e3", say("m3", "c"))] });
    state = chatReducer(state, { type: "olderInit", nextCursor: "e3" });
    expect(state.olderCursor).toBe("e3");
    state = chatReducer(state, { type: "olderPage", messages: [hist("e1", say("m1", "a")), hist("e2", say("m2", "b"))], nextCursor: "e1" });
    expect(ids(state)).toEqual(["e1", "e2", "e3"]);
    expect(state.lastEventId).toBe("e3");
    expect(state.olderCursor).toBe("e1");
    // 다시 읽은 첫 쪽의 커서로 되돌리지 않는다
    expect(chatReducer(state, { type: "olderInit", nextCursor: "e3" }).olderCursor).toBe("e1");
    state = chatReducer(state, { type: "olderPage", messages: [hist("e0", say("m0", "z"))] });
    expect(state.olderCursor).toBeUndefined();
    expect(state.olderDone).toBe(true);
    expect(ids(state)).toEqual(["e0", "e1", "e2", "e3"]);
  });

  it("옛 쪽의 같은 심부름 진행 카드는 더 새로운 진행 카드를 덮지 않는다 (다녀옴 위에 하는 중이 되살아나지 않는다)", () => {
    const live = (state: string): StoredChatEvent => ({ type: "live_card", live: { errandId: "e1", state, title: state } } as unknown as StoredChatEvent);
    const titleOf = (s: ChatState) => {
      const item = s.items.find((i) => i.kind === "event" && i.event.type === "live_card");
      return item && item.kind === "event" && item.event.type === "live_card" ? item.event.live.title : undefined;
    };
    let state = chatReducer(emptyChatState, { type: "history", messages: [hist("e5", live("done"))] });
    state = chatReducer(state, { type: "olderPage", messages: [hist("e2", live("paying"))], nextCursor: "e2" });
    expect(titleOf(state)).toBe("done");
    expect(state.items.filter((i) => i.kind === "event")).toHaveLength(1);
    // 더 새로운 것은 그 자리에서 바뀐다
    state = chatReducer(state, { type: "event", eventId: "e9", event: live("refunded") });
    expect(titleOf(state)).toBe("refunded");
    state = chatReducer(state, { type: "olderPage", messages: [hist("e7", live("paying"))] });
    expect(titleOf(state)).toBe("refunded");
  });

  it("실제 데이터 순서(UUID v7): 하는 중 카드가 있는 상태에서 끝 카드가 스트림이나 기록으로 와도 같은 자리에서 끝으로 바뀐다", () => {
    const errandId = "01a24f11-1217-7000-abb7-89690a62295f";
    const live = (state: string): StoredChatEvent => ({ type: "live_card", live: { errandId, state, title: state } } as unknown as StoredChatEvent);
    const waiting = "01a24f7e-6365-7000-9d68-634796527cdf";
    const done = "01a25380-4c6b-7000-953c-8a206d7f44ae";
    const stateOf = (s: ChatState) => s.items.flatMap((i) => (i.kind === "event" && i.event.type === "live_card" ? [i.event.live.state] : []));
    const first = chatReducer(emptyChatState, { type: "history", messages: [hist(waiting, live("waiting"))] });
    expect(stateOf(chatReducer(first, { type: "event", eventId: done, event: live("done") }))).toEqual(["done"]);
    expect(stateOf(chatReducer(first, { type: "history", messages: [hist(done, live("done"))] }))).toEqual(["done"]);
    // 끝 카드가 먼저 보이고 옛 하는 중 카드가 나중에 위로 넘겨 와도 되살아나지 않는다
    const older = chatReducer(chatReducer(emptyChatState, { type: "history", messages: [hist(done, live("done"))] }), { type: "olderPage", messages: [hist(waiting, live("waiting"))] });
    expect(stateOf(older)).toEqual(["done"]);
  });

  it("처음부터 다음 쪽이 없으면 끝", () => {
    const state = chatReducer(emptyChatState, { type: "olderInit" });
    expect(state.olderDone).toBe(true);
  });

  it("같은 eventId는 한 번만 (멱등)", () => {
    let state = chatReducer(emptyChatState, { type: "event", eventId: "e1", event: say("m1", "a") });
    state = chatReducer(state, { type: "event", eventId: "e1", event: say("m1", "a") });
    state = chatReducer(state, { type: "history", messages: [hist("e1", say("m1", "a"))] });
    expect(state.items).toHaveLength(1);
  });

  it("늦게 온 옛 사건도 자리에 들어가고 lastEventId는 줄지 않는다", () => {
    let state = chatReducer(emptyChatState, { type: "event", eventId: "e3", event: say("m3", "c") });
    state = chatReducer(state, { type: "event", eventId: "e2", event: say("m2", "b") });
    expect(ids(state)).toEqual(["e2", "e3"]);
    expect(state.lastEventId).toBe("e3");
  });

  it("내 말풍선은 먼저 그리고, 기록에 같은 clientMessageId가 오면 그 자리를 확정한다", () => {
    let state = chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "안녕" });
    expect(state.items[0]).toMatchObject({ kind: "user", pending: true });
    state = chatReducer(state, { type: "history", messages: [hist("e1", { type: "user", text: "안녕", clientMessageId: "c1" })] });
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({ kind: "user", eventId: "e1", pending: false });
  });

  it("확정 전의 내 말은 보낼 때까지 받은 것 뒤, 그 뒤에 온 용이 말 앞에 선다", () => {
    let state = chatReducer(emptyChatState, { type: "event", eventId: "e1", event: say("m1", "옛 말") });
    state = chatReducer(state, { type: "userSent", clientMessageId: "c1", text: "또" });
    state = chatReducer(state, { type: "event", eventId: "e3", event: say("m3", "내 말에 대한 답") });
    expect(ids(state)).toEqual(["e1", "pending:c1", "e3"]);
    // 기록이 내 말을 확정하면 그 자리가 eventId로 굳는다
    state = chatReducer(state, { type: "history", messages: [hist("e2", { type: "user", text: "또", clientMessageId: "c1" })] });
    expect(ids(state)).toEqual(["e1", "e2", "e3"]);
  });

  it("빈 대화에서 보낸 말도 그 뒤에 온 답 앞에 선다, 말이 둘이면 보낸 순서", () => {
    let state = chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "하나" });
    state = chatReducer(state, { type: "userSent", clientMessageId: "c2", text: "둘" });
    state = chatReducer(state, { type: "event", eventId: "e1", event: say("m1", "답") });
    expect(ids(state)).toEqual(["pending:c1", "pending:c2", "e1"]);
  });

  it("같은 clientMessageId로 다시 보내면 말풍선은 하나, 다시 보내는 중이 된다", () => {
    let state = chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "x" });
    state = chatReducer(state, { type: "sendFailed", clientMessageId: "c1" });
    state = chatReducer(state, { type: "userSent", clientMessageId: "c1", text: "x" });
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({ pending: true, failed: false });
  });

  it("보내기 실패는 말풍선을 두고 표시만 한다", () => {
    let state = chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "x" });
    state = chatReducer(state, { type: "sendFailed", clientMessageId: "c1" });
    expect(state.items[0]).toMatchObject({ pending: false, failed: true });
  });

  it("토큰은 draft에 이어 붙고 지울 수 있다", () => {
    let state = chatReducer(emptyChatState, { type: "draftToken", text: "안" });
    state = chatReducer(state, { type: "draftToken", text: "녕" });
    expect(state.draft).toBe("안녕");
    expect(chatReducer(state, { type: "draftClear" }).draft).toBe("");
  });
});

describe("사진이 붙은 내 말 (DR-86)", () => {
  const photo = { id: "p1", w: 800, h: 600, url: "file:///local.jpg" };

  it("보낼 때 기기 안 사본으로 그리고, 확정되어도 그 사본을 쓴다 (서버 주소로 바뀌며 깜박이지 않는다)", () => {
    let state = chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "이거", atMs: 5, photos: [photo] });
    expect(state.items[0]).toMatchObject({ pending: true, photos: [photo], atMs: 5 });
    state = chatReducer(state, { type: "userConfirmed", eventId: "e1", clientMessageId: "c1", text: "이거", atMs: 9, photos: [{ ...photo, url: "https://signed/1" }] });
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({ eventId: "e1", pending: false, photos: [photo], atMs: 5 });
  });

  it("기록에서 온 사진 말은 서버 주소, null은 지남 그대로", () => {
    const state = chatReducer(emptyChatState, {
      type: "history",
      messages: [{ eventId: "e1", atMs: 7, event: { type: "user", text: "", photos: [{ id: "p1", w: 1, h: 1, url: null }] } }],
    });
    expect(state.items[0]).toMatchObject({ kind: "user", text: "", atMs: 7, photos: [{ id: "p1", url: null }] });
  });

  it("photoUrl은 그 사진이 붙은 말의 주소만 바꾼다", () => {
    let state = chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "a", photos: [photo, { ...photo, id: "p2" }] });
    state = chatReducer(state, { type: "photoUrl", photoId: "p2", url: "https://new" });
    expect(state.items[0]).toMatchObject({ photos: [{ id: "p1", url: "file:///local.jpg" }, { id: "p2", url: "https://new" }] });
  });
});

describe("답 쓰는 중 상태 (reply, DR-90)", () => {
  const started = () => chatReducer(chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c1", text: "말" }), { type: "replyStart", clientMessageId: "c1" });

  it("시작하면 reply가 서고 초안은 비며, 토큰이 오면 seq가 늘고 하는 일은 지워진다", () => {
    let state = started();
    expect(state.reply).toEqual({ clientMessageId: "c1", seq: 0 });
    state = chatReducer(state, { type: "replyActivity", kind: "web" });
    expect(state.reply).toEqual({ clientMessageId: "c1", activity: "web", seq: 1 });
    state = chatReducer(state, { type: "draftToken", text: "안" });
    expect(state.draft).toBe("안");
    expect(state.reply).toEqual({ clientMessageId: "c1", seq: 2 });
  });

  it("저장된 사건(카드)이 오면 한 줄만 지우고 seq를 센다 (replyBeat)", () => {
    let state = chatReducer(started(), { type: "replyActivity", kind: "search" });
    state = chatReducer(state, { type: "replyBeat" });
    expect(state.reply).toEqual({ clientMessageId: "c1", seq: 2 });
  });

  it("reply가 없으면 activity, beat, 토큰이 reply를 만들지 않는다", () => {
    let state = chatReducer(emptyChatState, { type: "replyActivity", kind: "web" });
    state = chatReducer(state, { type: "replyBeat" });
    state = chatReducer(state, { type: "draftToken", text: "a" });
    expect(state.reply).toBeUndefined();
  });

  it("replyEnd는 그 말의 reply만 지운다", () => {
    expect(chatReducer(started(), { type: "replyEnd", clientMessageId: "other" }).reply).toBeDefined();
    expect(chatReducer(started(), { type: "replyEnd", clientMessageId: "c1" }).reply).toBeUndefined();
  });

  it("멈춤: 초안과 reply를 지우고 내 말에 stopped 줄. 이미 들어온 카드는 그대로", () => {
    let state = chatReducer(started(), { type: "event", eventId: "e5", event: say("m1", "카드 앞 말") });
    state = chatReducer(state, { type: "draftToken", text: "쓰던 글" });
    state = chatReducer(state, { type: "replyStopped", clientMessageId: "c1" });
    expect(state.draft).toBe("");
    expect(state.reply).toBeUndefined();
    expect(state.items.find((i) => i.kind === "user")).toMatchObject({ note: "stopped", pending: false });
    expect(state.items.some((i) => i.kind === "event")).toBe(true);
  });

  it("서버가 error 사건으로 알린 코드는 줄에 남는다 (다시 보내면 지워진다)", () => {
    const state = chatReducer(started(), { type: "replyFailed", clientMessageId: "c1", code: "SERVICE_UNAVAILABLE" });
    expect(state.items[0]).toMatchObject({ note: "failed", noteCode: "SERVICE_UNAVAILABLE" });
    const again = chatReducer(chatReducer(state, { type: "userSent", clientMessageId: "c1", text: "말" }), { type: "replyStart", clientMessageId: "c1" });
    expect(again.items[0]).not.toHaveProperty("noteCode");
  });

  it("못 받음: failed 줄, 같은 말을 다시 보내면(replyStart) 줄이 지워진다", () => {
    let state = chatReducer(started(), { type: "replyFailed", clientMessageId: "c1" });
    expect(state.items[0]).toMatchObject({ note: "failed", pending: false, failed: false });
    expect(state.reply).toBeUndefined();
    state = chatReducer(state, { type: "userSent", clientMessageId: "c1", text: "말" });
    state = chatReducer(state, { type: "replyStart", clientMessageId: "c1" });
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).not.toHaveProperty("note");
    expect(state.items[0]).toMatchObject({ pending: true });
  });

  it("끼어들기와 고르는 줄의 sendFailed는 답 쪽 줄(note)을 만들지 않는다", () => {
    const state = chatReducer(chatReducer(emptyChatState, { type: "userSent", clientMessageId: "c2", text: "x" }), { type: "sendFailed", clientMessageId: "c2" });
    expect(state.items[0]).toMatchObject({ failed: true });
    expect(state.items[0]).not.toHaveProperty("note");
  });

  it("내 말이 서버에 확정된 뒤에도 줄은 그 말 아래에 남는다", () => {
    let state = chatReducer(started(), { type: "userConfirmed", eventId: "e1", text: "말", clientMessageId: "c1" });
    state = chatReducer(state, { type: "replyStopped", clientMessageId: "c1" });
    expect(state.items[0]).toMatchObject({ eventId: "e1", note: "stopped" });
  });

  it("멈춘 말이 서버에서 다시 확정되어 와도 (stopped) 먼저 그린 내 말풍선 아래 멈췄어요가 붙는다", () => {
    const state = chatReducer(started(), { type: "userConfirmed", eventId: "e1", text: "말", clientMessageId: "c1", stopped: true });
    expect(state.items[0]).toMatchObject({ eventId: "e1", note: "stopped" });
  });
});
