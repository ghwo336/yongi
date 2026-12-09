import type { ConfirmCard, LiveCardView, StoredChatEvent } from "@yongi/shared";
import { chatReducer, emptyChatState } from "./chat-state";
import type { ChatState } from "./chat-state";
import { planMarketFolds } from "./market-fold";

const card = (patch: Partial<ConfirmCard>): ConfirmCard => ({ errandId: "e1", action: "peer", variant: "pay", say: "안내", lines: [], notes: [], ...patch });
const confirm = (c: ConfirmCard): StoredChatEvent => ({ type: "confirm_card", card: c });
const live = (patch: Partial<LiveCardView>): StoredChatEvent => ({ type: "live_card", live: { errandId: "e1", state: "done", icon: "tag", title: "에어팟 프로 2세대", ...patch } });
const draft = card({ itemKey: "l1", fold: { status: "지난 초안" }, market: { title: "에어팟 프로 2세대", photos: [{ id: "p", url: "https://img.test/p.jpg", w: 1, h: 1 }] }, primary: { label: "올려 줘", action: { do: "confirm" } }, consentToken: "t", expiresAtMs: 1 });
const listed = live({ itemKey: "l1", fold: { status: "올렸어요 · 95,000원" } });
const talk = (text = "안녕") => live({ itemKey: "l1", state: "waiting", title: "별용이와 이야기 중", sub: "에어팟 프로 2세대", fold: { status: "별용이와 이야기 중" }, market: { dealId: "d1", threadId: "t1", statusLabel: "진행 중", lines: [{ from: "theirs", text, at: 1 }] } });

const build = (...events: StoredChatEvent[]): ChatState =>
  events.reduce<ChatState>((state, event, i) => chatReducer(state, { type: "event", eventId: "e" + String(i + 1).padStart(2, "0"), event }), emptyChatState);
const modes = (state: ChatState) => state.items.map((_, i) => planMarketFolds(state).get(i)?.mode);

describe("중고 카드 접기 계획 (DR-98)", () => {
  it("살아 있는 초안은 크게 둔다 (눌러야 할 카드)", () => {
    expect(modes(build(confirm(draft)))).toEqual(["big"]);
  });

  it("초안 다음에 올렸어요 줄이 오면 초안은 빠지고 줄 하나만 남는다", () => {
    const state = build(confirm(draft), listed);
    expect(modes(state)).toEqual(["hide", "fold"]);
    expect(planMarketFolds(state).get(1)).toMatchObject({ line: { title: "에어팟 프로 2세대", status: "올렸어요 · 95,000원", tone: "muted", live: false, errandId: "e1" } });
  });

  it("누른 카드(씀)는 결과 줄이 오기 전까지 크게 남는다", () => {
    let state = build(confirm(draft));
    const key = state.items[0]?.key as string;
    state = chatReducer(state, { type: "pressed", key, errandId: "e1", button: "primary", label: "올려 줘", busy: true });
    state = chatReducer(state, { type: "pressEnd", key, outcome: "used" });
    expect(modes(state)).toEqual(["big"]);
  });

  it("지난 초안(마지막 사건이고 눌릴 수 없다)은 카드 자신의 fold 줄", () => {
    let state = build(confirm(draft));
    const key = state.items[0]?.key as string;
    state = chatReducer(state, { type: "pressEnd", key, outcome: "expired" });
    expect(planMarketFolds(state).get(0)).toMatchObject({ mode: "fold", line: { status: "지난 초안", photoUrl: "https://img.test/p.jpg" } });
  });

  it("정산 끝 카드는 별점을 매기기 전까지 크게, 매기면 줄 (good 톤)", () => {
    const done = card({ action: "none", variant: "result", title: "에어팟 프로 2세대", itemKey: "l1", fold: { status: "팔았어요 · 85,000원", tone: "good", deal: true }, market: { dealId: "d1", rateFor: "별용이와 거래는 어땠어요?" } });
    let state = build(confirm(done));
    expect(modes(state)).toEqual(["big"]);
    state = chatReducer(state, { type: "pressEnd", key: state.items[0]?.key as string, outcome: "used" });
    expect(planMarketFolds(state).get(0)).toMatchObject({ mode: "fold", line: { title: "에어팟 프로 2세대", status: "팔았어요 · 85,000원", tone: "good" } });
  });

  it("별점 물음이 없는 끝 카드(환불로 끝남 등)와 버튼 없는 카드는 살아 있어도 줄", () => {
    const done = card({ action: "none", variant: "result", title: "에어팟", itemKey: "l1", fold: { status: "환불됐어요" }, market: { dealId: "d1" } });
    expect(planMarketFolds(build(confirm(done))).get(0)).toMatchObject({ mode: "fold", line: { status: "환불됐어요" } });
  });

  it("이야기 중 줄은 성사 확인 카드를 가리지 않고, 늦게 와도 거래 줄을 되돌리지 않는다 (앞 줄이면 이야기가 대신한다)", () => {
    const dealCard = card({ itemKey: "l1", fold: { status: "지난 확인", deal: true }, offer: { title: "에어팟 프로 2세대", icon: "tag" }, primary: { label: "이대로 팔래", action: { do: "confirm" } }, consentToken: "t2", expiresAtMs: 1 });
    // 성사 제안 카드(크게) 뒤에 늦은 이야기 줄
    expect(modes(build(confirm(dealCard), talk()))).toEqual(["big", "hide"]);
    // 팔기로 했어요 줄 뒤에 늦은 이야기 줄
    const agreed = live({ itemKey: "l1", fold: { status: "팔기로 했어요 · 12월 11일(목) 오후 7:00", deal: true } });
    expect(modes(build(agreed, talk()))).toEqual(["fold", "hide"]);
    // 올렸어요(거래 아님) 뒤의 이야기 줄은 그 줄을 대신한다
    expect(modes(build(listed, talk()))).toEqual(["hide", "fold"]);
    // 거래가 접힌 줄(안 팔기로) 뒤에 물건이 다시 열려 온 새 이야기도 보인다
    const declined = live({ itemKey: "l1", fold: { status: "안 팔기로 했어요" } });
    expect(modes(build(agreed, declined, talk()))).toEqual(["hide", "hide", "fold"]);
    // 카드의 제목은 offer.title에서
    expect(planMarketFolds(build(confirm({ ...dealCard, primary: undefined }))).get(0)).toMatchObject({ line: { title: "에어팟 프로 2세대" } });
  });

  it("끝난 이야기 줄은 심부름 상세로, 이야기 중 줄만 이야기 화면으로 간다", () => {
    const ended = live({ itemKey: "l1", title: "별용이와 이야기 끝", sub: "에어팟 프로 2세대", fold: { status: "별용이와 이야기 끝 · 안 맞았어요" }, market: { dealId: "d1", threadId: "t1", statusLabel: "끝남", ended: { reason: "mismatch", text: "x" } } });
    expect((planMarketFolds(build(ended)).get(0) as { line: { threadId?: string } }).line.threadId).toBeUndefined();
    expect((planMarketFolds(build(talk())).get(0) as { line: { threadId?: string } }).line.threadId).toBe("t1");
  });

  it("다른 물건의 줄은 서로 빼지 않는다. 키가 없는 카드는 건드리지 않는다", () => {
    const other = live({ errandId: "e2", itemKey: "w1", fold: { status: "찾는 중" }, state: "waiting" });
    const plain = confirm(card({ errandId: "e9", market: { title: "옛 카드" }, primary: { label: "좋아", action: { do: "confirm" } } }));
    const state = build(listed, other, plain);
    expect(modes(state)).toEqual(["fold", "fold", undefined]);
    expect(planMarketFolds(state).get(1)).toMatchObject({ line: { live: true } });
  });

  it("새 소식이 오면 옛 줄은 빠지고 최신 줄이 맨 아래에 온다", () => {
    const state = build(listed, { type: "say", messageId: "m", text: "다른 말" }, live({ itemKey: "l1", fold: { status: "팔기로 했어요 · 12월 11일(목) 오후 7:00" } }));
    expect(modes(state)).toEqual(["hide", undefined, "fold"]);
  });

  it("이야기 줄(말이 오가도 같은 글)은 처음 줄 자리를 지키고 최신 값만 바뀐다", () => {
    const state = build(talk("하나"), { type: "say", messageId: "m", text: "끼어든 말" }, talk("둘"), talk("셋"));
    expect(modes(state)).toEqual(["fold", undefined, "hide", "hide"]);
    expect(planMarketFolds(state).get(0)).toMatchObject({ line: { title: "에어팟 프로 2세대", status: "별용이와 이야기 중", live: true, threadId: "t1" } });
  });

  it("이야기 끝으로 글이 바뀌면 같은 자리가 아니라 새 줄이 아래에 온다", () => {
    const ended = live({ itemKey: "l1", title: "별용이와 이야기 끝", sub: "에어팟 프로 2세대", fold: { status: "별용이와 이야기 끝 · 거래로 넘어갔어요" }, market: { dealId: "d1", threadId: "t1", statusLabel: "끝남" } });
    const state = build(talk(), { type: "say", messageId: "m", text: "말" }, ended);
    expect(modes(state)).toEqual(["hide", undefined, "fold"]);
  });

  it("기록을 다시 읽어도 같다 (옛 쪽이 뒤에 합쳐져도 물건마다 마지막 상태 하나)", () => {
    let state = chatReducer(emptyChatState, { type: "history", messages: [{ eventId: "e5", atMs: 1, event: live({ itemKey: "l1", fold: { status: "팔았어요 · 1원", tone: "good" } }) }] });
    state = chatReducer(state, { type: "olderPage", messages: [{ eventId: "e1", atMs: 1, event: confirm(draft) }, { eventId: "e3", atMs: 1, event: listed }] });
    expect(modes(state)).toEqual(["hide", "hide", "fold"]);
  });

  it("접힌 줄을 싣는 진행 카드는 제자리에서 바뀌지 않고 새 사건으로 쌓인다 (itemKey가 없는 진행 카드는 그대로 제자리)", () => {
    const state = build(listed, live({ itemKey: "l1", fold: { status: "다음" } }));
    expect(state.items).toHaveLength(2);
    const plain = build(live({ title: "a" }), live({ title: "b" }));
    expect(plain.items).toHaveLength(1);
  });
});
