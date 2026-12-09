// design: ChatWaitStart.dc.html 2026-12-09
// design: ChatWaitActivity.dc.html 2026-12-09
// design: ChatWaitSlow.dc.html 2026-12-09
// design: ChatStreaming.dc.html 2026-12-09
// design: ChatStopped.dc.html 2026-12-09
// design: ChatSendFailed.dc.html 2026-12-09
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ChatEvent, StoredChatEvent } from "@yongi/shared";
import { SseHttpError } from "../../../lib/sse";
import type { SseFrame, SseRequest, SseTransport } from "../../../lib/sse";
import { meReply } from "../../../testing/mock-api";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { useOnlineStore } from "../../net/use-online";
import { REPLY_SILENCE_MS, STOP_TIMEOUT_MS, resetSendMessageState } from "../hooks/use-send-message";
import { WORK_LINE_DELAY_MS, WORK_LINE_HOLD_MS, WORK_LINE_SLOW_MS } from "../hooks/use-work-line";
import { chatReducer, emptyChatState } from "../store/chat-state";
import { usePhotoTrayStore } from "../store/photo-tray-store";
import { useDraftStore } from "../store/draft-store";
import { useScrollStore } from "../store/scroll-store";
import { ChatHeaderContainer } from "./ChatHeaderContainer";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { ComposerContainer } from "./ComposerContainer";

const ME = meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true });
const data = (event: ChatEvent, id?: string): SseFrame => ({ ...(id === undefined ? {} : { id }), data: JSON.stringify(event) });
const say = (messageId: string, text: string): StoredChatEvent => ({ type: "say", messageId, text });

function Screen() {
  return (
    <>
      <ChatHeaderContainer />
      <ChatThreadContainer />
      <ComposerContainer />
    </>
  );
}

type PostScript = (request: SseRequest, onFrame: (f: SseFrame) => void) => Promise<void>;

/** POST /chat/messages의 응답을 시험이 정한다 (열린 채로 두고 프레임을 손으로 넣을 수도 있다). 멈추기 요청은 204 */
async function renderWait(post: PostScript) {
  const posts: SseRequest[] = [];
  const sse: SseTransport = (request, onFrame) => {
    if (request.method === "POST") {
      posts.push(request);
      return post(request, onFrame);
    }
    return new Promise<void>(() => undefined);
  };
  const app = createTestApp({
    sse,
    handlers: {
      "GET /api/me": { body: ME },
      "GET /api/chat/history": { body: { messages: [] } },
    },
  });
  const view = await renderWithApp(<Screen />, app, { me: ME });
  await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
  return { app, posts, ...view };
}

const idOf = (request: SseRequest): string => (JSON.parse(request.body ?? "{}") as { clientMessageId: string }).clientMessageId;
const input = () => screen.getByPlaceholderText("꽃용이에게 시키기");
const stopsOf = (app: { mockApi: { requests: { key: string }[] } }): string[] => app.mockApi.requests.map((r) => r.key).filter((k) => k.endsWith("/stop"));

/** 열린 채로 두는 응답: 시험이 `frames`로 프레임을 넣고 `finish`로 끝낸다 */
function openPost() {
  let push: (f: SseFrame) => void = () => undefined;
  let finish: () => void = () => undefined;
  let fail: (e: unknown) => void = () => undefined;
  const script: PostScript = (request, onFrame) =>
    new Promise<void>((resolve, reject) => {
      push = onFrame;
      finish = resolve;
      fail = reject;
      request.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  return { script, frame: (f: SseFrame) => push(f), finish: () => finish(), fail: (e: unknown) => fail(e) };
}

const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  useOnlineStore.setState({ online: true });
  useDraftStore.setState({ draft: "" });
  useScrollStore.setState({ atBottom: true });
  resetSendMessageState();
});
afterEach(() => jest.useRealTimers());

async function send(text: string): Promise<void> {
  await fireEvent.changeText(input(), text);
  await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
}

describe("ChatWaitStart: 보내자마자 점, 멈추기 버튼", () => {
  it("보내자마자 내 말풍선 아래 기다림 점이 뜬다 (지연 없음). 읽기 글, 마이크 자리는 멈추기", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("혼자, 서울역. SRT 남은 자리 있어?");
    await waitFor(() => expect(screen.getByText("혼자, 서울역. SRT 남은 자리 있어?")).toBeTruthy());
    expect(screen.getByTestId("bubble-waiting")).toBeTruthy();
    expect(screen.getByLabelText("꽃용이가 답을 쓰는 중")).toBeTruthy();
    expect(screen.getAllByTestId("pulse-dot", { includeHiddenElements: true })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "멈추기" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "말로 시키기" })).toBeNull();
    // 하는 일 한 줄은 0.6초 뒤 (그 전에는 점만)
    expect(screen.queryByTestId("work-line")).toBeNull();
  });

  it("첫 글자가 오면 같은 자리에서 글 말풍선이 되고 점은 없어진다, 끝나면 마이크로 돌아온다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("안녕");
    await act(async () => open.frame(data({ type: "token", text: "안녕하" })));
    await advance(20);
    expect(screen.getByText("안녕하")).toBeTruthy();
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
    await act(async () => {
      open.frame(data(say("m1", "안녕하세용"), "e2"));
      open.frame(data({ type: "done", messageId: "e2" }));
      open.finish();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy());
    expect(screen.getByText("안녕하세용")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "멈추기" })).toBeNull();
  });

  it("글을 쓰기 시작하면 멈추기 자리가 보내기 버튼이 된다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("첫 말");
    expect(screen.getByRole("button", { name: "멈추기" })).toBeTruthy();
    await fireEvent.changeText(input(), "다음 말");
    expect(screen.getByRole("button", { name: "보내기" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "멈추기" })).toBeNull();
  });
});

describe("ChatWaitActivity: 점 + 하는 일 한 줄", () => {
  it("0.6초 동안은 점만, 그 뒤 기본 일(생각하는 중) 한 줄", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await advance(WORK_LINE_DELAY_MS - 50);
    expect(screen.queryByTestId("work-line")).toBeNull();
    await advance(100);
    expect(screen.getByText("생각하는 중")).toBeTruthy();
  });

  it("서버가 activity를 알리면 그 일의 글과 아이콘, 0.6초 넘게 이어져야 띄운다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame(data({ type: "activity", kind: "web" })));
    await advance(WORK_LINE_DELAY_MS - 50);
    expect(screen.queryByText("웹에서 찾는 중")).toBeNull();
    await advance(100);
    expect(screen.getByText("웹에서 찾는 중")).toBeTruthy();
    expect(screen.getByTestId("icon-globe", { includeHiddenElements: true })).toBeTruthy();
  });

  it("바뀌어도 한 줄을 0.8초는 둔다 (깜빡임 막기)", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame(data({ type: "activity", kind: "search" })));
    await advance(WORK_LINE_DELAY_MS + 10);
    expect(screen.getByText("알맞은 곳 찾는 중")).toBeTruthy();
    await act(async () => open.frame(data({ type: "activity", kind: "check" })));
    await advance(WORK_LINE_HOLD_MS - 100);
    expect(screen.queryByText("자리 확인하는 중")).toBeNull();
    expect(screen.getByText("알맞은 곳 찾는 중")).toBeTruthy();
    await advance(200);
    expect(screen.getByText("자리 확인하는 중")).toBeTruthy();
  });

  it("첫 글자가 오면 한 줄은 바로 지워진다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame(data({ type: "activity", kind: "notes" })));
    await advance(WORK_LINE_DELAY_MS + 10);
    expect(screen.getByText("노트 보는 중")).toBeTruthy();
    await act(async () => open.frame(data({ type: "token", text: "찾았어용" })));
    await advance(20);
    expect(screen.queryByText("노트 보는 중")).toBeNull();
    expect(screen.getByText("찾았어용")).toBeTruthy();
  });

  it("모르는 kind는 생각하는 중으로 그린다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame({ data: JSON.stringify({ type: "activity", kind: "future" }) }));
    await advance(WORK_LINE_DELAY_MS + 10);
    expect(screen.getByText("생각하는 중")).toBeTruthy();
  });

  it("사진이 든 말은 처음 하는 일이 photo (상태 규칙)", () => {
    // 사진 보내기 흐름은 ChatPhotos 시험이 다룬다: 여기서는 상태 규칙만 본다
    const state = chatReducer(emptyChatState, { type: "replyStart", clientMessageId: "c1", photo: true });
    expect(state.reply).toEqual({ clientMessageId: "c1", activity: "photo", seq: 0 });
  });
});

describe("ChatWaitSlow: 8초", () => {
  it("새 글도 새 일도 8초 없으면 한 줄 아래 둘째 줄, 새 사건이 오면 다시 센다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame(data({ type: "activity", kind: "web" })));
    await advance(WORK_LINE_SLOW_MS - 100);
    expect(screen.queryByTestId("work-line-slow")).toBeNull();
    await act(async () => open.frame(data({ type: "activity", kind: "web" })));
    await advance(WORK_LINE_SLOW_MS - 100);
    expect(screen.queryByTestId("work-line-slow")).toBeNull();
    await advance(200);
    expect(screen.getByText("시간이 조금 걸리고 있어요. 그만하려면 멈추기를 눌러 주세요.")).toBeTruthy();
    expect(screen.getByText("웹에서 찾는 중")).toBeTruthy();
  });

  it("글이 오다 8초 멈추면 쓰던 말풍선 아래 한 줄과 작은 점, 둘째 줄", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame(data({ type: "token", text: "자리를 보니" })));
    await advance(20);
    await advance(WORK_LINE_SLOW_MS + 10);
    expect(screen.getByText("자리를 보니")).toBeTruthy();
    expect(screen.getByTestId("work-line-slow")).toBeTruthy();
    expect(screen.getAllByTestId("pulse-dot", { includeHiddenElements: true }).filter((d) => d.props.style?.width === 4 || JSON.stringify(d.props.style).includes('"width":4')).length).toBeGreaterThan(0);
  });
});

describe("ChatStreaming: 답 중간에 일할 때", () => {
  it("글이 오다가 도구를 쓰면 쓰던 말풍선은 그대로, 아래에 한 줄과 작은 점 4 x 3", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => open.frame(data({ type: "token", text: "SRT는 세 편 남았어용." })));
    await advance(20);
    await act(async () => open.frame(data({ type: "activity", kind: "check" })));
    await advance(WORK_LINE_DELAY_MS + 10);
    await waitFor(() => expect(screen.getByText("자리 확인하는 중")).toBeTruthy());
    expect(screen.getByText("SRT는 세 편 남았어용.")).toBeTruthy();
    const dots = screen.getAllByTestId("pulse-dot", { includeHiddenElements: true });
    expect(dots.some((d) => JSON.stringify(d.props.style).includes('"width":4'))).toBe(true);
  });
});

describe("ChatStopped: 멈추기", () => {
  it("누르면 서버에 멈추기를 보내고, 쓰던 글은 지우고, 내 말풍선 아래 '멈췄어요', 마이크로 돌아온다", async () => {
    const open = openPost();
    const { app, posts } = await renderWait(open.script);
    await send("길게 알아봐 줘");
    const id = idOf(posts[0]!);
    app.mockApi.on("POST /api/chat/messages/" + id + "/stop", { status: 204 });
    await act(async () => open.frame(data({ type: "token", text: "알아보는 중이" })));
    await advance(20);
    expect(screen.getByText("알아보는 중이")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "멈추기" }));
    await waitFor(() => expect(stopsOf(app)).toEqual(["POST /api/chat/messages/" + id + "/stop"]));
    await waitFor(() => expect(screen.queryByText("알아보는 중이")).toBeNull());
    expect(screen.getByText("멈췄어요")).toBeTruthy();
    expect(screen.getByText("길게 알아봐 줘")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy());
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
    expect(screen.queryByTestId("work-line")).toBeNull();
  });

  it("멈춘 뒤 서버가 보낸 글, 하는 일, done은 그리지 않고 이미 띄운 카드(저장된 사건)는 그대로 받는다", async () => {
    const open = openPost();
    const { app, posts } = await renderWait(open.script);
    await send("카드 만들어 줘");
    app.mockApi.on("POST /api/chat/messages/" + idOf(posts[0]!) + "/stop", { status: 204 });
    await act(async () => open.frame(data({ type: "activity", kind: "check" })));
    await fireEvent.press(screen.getByRole("button", { name: "멈추기" }));
    await waitFor(() => expect(screen.getByText("멈췄어요")).toBeTruthy());
    await act(async () => {
      open.frame(data({ type: "token", text: "늦게 온 글" }));
      open.frame(data({ type: "activity", kind: "web" }));
      open.frame(data({ type: "done", stopped: true }));
    });
    await advance(WORK_LINE_DELAY_MS + 50);
    expect(screen.queryByText("늦게 온 글")).toBeNull();
    expect(screen.queryByText("웹에서 찾는 중")).toBeNull();
    expect(screen.getByText("멈췄어요")).toBeTruthy();
  });

  it("서버에 멈추기가 닿지 않아도 이 화면은 멈춘 채다 (자동으로 다시 보내지 않는다)", async () => {
    const open = openPost();
    const { app, posts } = await renderWait(open.script);
    await send("x");
    app.mockApi.on("POST /api/chat/messages/" + idOf(posts[0]!) + "/stop", { status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await fireEvent.press(screen.getByRole("button", { name: "멈추기" }));
    await waitFor(() => expect(screen.getByText("멈췄어요")).toBeTruthy());
    await advance(5000);
    expect(posts).toHaveLength(1);
    expect(stopsOf(app)).toHaveLength(1);
  });

  it("답을 쓰는 중에 새 말을 보내면 앞의 답을 멈추고 새 말을 보낸다 (멈추기 요청 뒤 새 POST)", async () => {
    const open = openPost();
    const { app, posts } = await renderWait(open.script);
    await send("첫 말");
    const first = idOf(posts[0]!);
    app.mockApi.on("POST /api/chat/messages/" + first + "/stop", { status: 204 });
    await send("아니 이걸로 해 줘");
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(stopsOf(app)).toEqual(["POST /api/chat/messages/" + first + "/stop"]);
    expect(idOf(posts[1]!)).not.toBe(first);
    // 첫 말 아래 멈췄어요, 새 말은 기다림 점
    await waitFor(() => expect(screen.getByText("멈췄어요")).toBeTruthy());
    expect(screen.getByTestId("bubble-waiting")).toBeTruthy();
  });
});

describe("ChatSendFailed: 60초 못 받음", () => {
  it("사건이 60초 없으면 끊고 '답을 받지 못했어요 · 다시 보내기', 마이크로 돌아온다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("조용한 말");
    await advance(REPLY_SILENCE_MS - 1000);
    expect(screen.queryByText("답을 받지 못했어요")).toBeNull();
    await advance(1100);
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy();
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
    expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy();
  });

  it("사건(token, activity)이 오면 60초를 다시 센다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await advance(REPLY_SILENCE_MS - 1000);
    await act(async () => open.frame(data({ type: "activity", kind: "web" })));
    await advance(REPLY_SILENCE_MS - 1000);
    expect(screen.queryByText("답을 받지 못했어요")).toBeNull();
    await advance(1500);
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
  });

  it("다시 보내기는 같은 clientMessageId로, 사람이 눌렀을 때 한 번만", async () => {
    let calls = 0;
    const open = openPost();
    const { posts } = await renderWait((request, onFrame) => {
      calls += 1;
      return calls === 1 ? open.script(request, onFrame) : Promise.resolve();
    });
    await send("다시 보낼 말");
    await advance(REPLY_SILENCE_MS + 100);
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    expect(posts).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(idOf(posts[1]!)).toBe(idOf(posts[0]!));
    expect(screen.getAllByText("다시 보낼 말")).toHaveLength(1);
    await advance(10_000);
    expect(posts).toHaveLength(2);
  });

  it("끊김(오프라인)이면 다시 보내기가 비활성", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await advance(REPLY_SILENCE_MS + 100);
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeDisabled();
  });
});

describe("멈추기가 닿지 않을 때 (DR-90 리뷰 반영)", () => {
  const stopRequests = (app: { mockApi: { requests: { key: string; query: Record<string, string> }[] } }) => app.mockApi.requests.filter((r) => r.key.endsWith("/stop"));

  it("앞 답의 멈추기 요청이 멎어도 새 말풍선은 바로 그려지고, 3초 뒤에는 멈추기 결과와 상관없이 보낸다", async () => {
    const open = openPost();
    const { app, posts } = await renderWait(open.script);
    await send("첫 말");
    const first = idOf(posts[0]!);
    app.mockApi.on("POST /api/chat/messages/" + first + "/stop", () => new Promise<never>(() => undefined)); // 응답이 영영 없다
    await send("둘째 말");
    await waitFor(() => expect(screen.getByText("둘째 말")).toBeTruthy()); // 말풍선이 먼저
    expect(screen.getByText("멈췄어요")).toBeTruthy(); // 앞 답은 이 화면에서 바로 멈췄다
    expect(posts).toHaveLength(1); // 멈추기를 짧게 기다리는 중
    await advance(STOP_TIMEOUT_MS + 100);
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(idOf(posts[1]!)).not.toBe(first);
  });

  it("멈추기가 실패하면 다음 새 말을 보내기 전에 같은 멈추기를 한 번 더 보낸다 (서버가 앞 답을 쓰는 중으로 보고 거절하지 않게)", async () => {
    const open = openPost();
    const { app, posts } = await renderWait(open.script);
    await send("첫 말");
    const first = idOf(posts[0]!);
    let stopCalls = 0;
    app.mockApi.on("POST /api/chat/messages/" + first + "/stop", () => {
      stopCalls += 1;
      return stopCalls === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { status: 204 };
    });
    await fireEvent.press(screen.getByRole("button", { name: "멈추기" }));
    await waitFor(() => expect(screen.getByText("멈췄어요")).toBeTruthy());
    await waitFor(() => expect(stopCalls).toBe(1));
    await send("새 말");
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(stopCalls).toBe(2); // 새 POST 전에 한 번 더 (사람이 보낸 새 말 한 번에 한 번만)
    await advance(10_000);
    expect(stopCalls).toBe(2);
  });

  it("60초 못 받음: 서버에도 멈추기(giveUp)를 보내고, 닿지 못했으면 다음 새 말 전에 다시 보낸다. 다시 보내기는 같은 키다", async () => {
    const open = openPost();
    let calls = 0;
    const { app, posts } = await renderWait((request, onFrame) => {
      calls += 1;
      return calls === 1 ? open.script(request, onFrame) : Promise.resolve();
    });
    await send("조용한 말");
    const first = idOf(posts[0]!);
    let stopCalls = 0;
    app.mockApi.on("POST /api/chat/messages/" + first + "/stop", () => {
      stopCalls += 1;
      return stopCalls === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { status: 204 };
    });
    await advance(REPLY_SILENCE_MS + 100);
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    await waitFor(() => expect(stopCalls).toBe(1));
    expect(stopRequests(app)[0]?.query).toEqual({ giveUp: "1" }); // 사람이 멈춘 게 아니라 앱이 포기한 것
    // 다른 새 말: 닿지 못한 멈추기를 먼저 다시 보낸다, 그 말은 막히지 않고 간다 (보호 장치가 풀려 있다)
    await send("다른 말");
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(stopCalls).toBe(2);
    expect(idOf(posts[1]!)).not.toBe(first);
    expect(stopRequests(app)[1]?.query).toEqual({ giveUp: "1" });
  });

  it("서버가 error 사건을 보내면 '답을 받지 못했어요 · 다시 보내기'를 띄우고 점과 글은 지운다 (연결이 곧 닫힌다)", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("실패할 말");
    await act(async () => open.frame(data({ type: "activity", kind: "search" })));
    await act(async () => {
      open.frame(data({ type: "error", code: "SERVICE_UNAVAILABLE" }));
      open.finish();
    });
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy();
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
    expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy();
  });

  it("사람이 멈추지 않았는데 서버가 done stopped로 끝내면 '멈췄어요'로 보인다 (조용히 사라지지 않는다)", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("x");
    await act(async () => {
      open.frame(data({ type: "done", stopped: true }));
      open.finish();
    });
    await waitFor(() => expect(screen.getByText("멈췄어요")).toBeTruthy());
  });
});

describe("답이 끝났다는 신호 없이 닫힌 스트림 (옛 서버, 중간 장치)", () => {
  it("done도 저장된 say도 없이 정상으로 닫히면 '답을 받지 못했어요 · 다시 보내기'다 (조용히 사라지지 않는다)", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("닫힌 말");
    await act(async () => {
      open.frame(data({ type: "activity", kind: "web" }));
      open.finish();
    });
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy();
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
  });

  it("저장된 say나 done을 받고 닫히면 정상이다", async () => {
    const open = openPost();
    await renderWait(open.script);
    await send("정상 말");
    await act(async () => {
      open.frame(data(say("m9", "네용"), "e9"));
      open.finish();
    });
    await advance(50);
    expect(screen.queryByText("답을 받지 못했어요")).toBeNull();
  });
});

const PHOTO_ID = "0193a000-0000-7000-8000-000000000001";

describe("DR-94: 같은 결과로 거절된 말 (이유 코드), 멈춘 말 기억", () => {
  const rejectWith = (reason: string | undefined) => async (_request: SseRequest): Promise<void> => {
    throw new SseHttpError(400, { code: "VALIDATION_FAILED", ...(reason === undefined ? {} : { reason }) });
  };

  it("too_long: 이유 한 줄과 '고쳐 쓰기'. 누르면 글이 입력칸으로 돌아오고 내 말풍선은 지워진다", async () => {
    await renderWait(rejectWith("too_long"));
    await send("아주 긴 말");
    await waitFor(() => expect(screen.getByText("말이 너무 길어요. 2,000자까지 보낼 수 있어요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "다시 보내기" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "고쳐 쓰기" }));
    expect(useDraftStore.getState().draft).toBe("아주 긴 말");
    await advance(300);
    expect(screen.queryByLabelText("나: 아주 긴 말")).toBeNull();
    expect(screen.queryByText(/말이 너무 길어요/)).toBeNull();
  });

  it("사진이 붙은 말을 고쳐 쓰면 올린 사진 참조가 미리 보기 칸에 올라간 채로 돌아온다 (다시 올리지 않는다, DR-97)", async () => {
    const { app } = await renderWait(rejectWith("too_long"));
    await act(async () => usePhotoTrayStore.getState().restore([{ key: 1, file: { uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }, state: "done", photoId: PHOTO_ID, w: 150, h: 200 }]));
    await send("아주 긴 말");
    await waitFor(() => expect(screen.getByRole("button", { name: "고쳐 쓰기" })).toBeTruthy());
    expect(usePhotoTrayStore.getState().items).toHaveLength(0); // 보낸 말로 옮겨 갔다
    await fireEvent.press(screen.getByRole("button", { name: "고쳐 쓰기" }));
    expect(useDraftStore.getState().draft).toBe("아주 긴 말");
    const items = usePhotoTrayStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ state: "done", photoId: PHOTO_ID, w: 150, h: 200 });
    await advance(300);
    expect(app.mockApi.count("POST /api/chat/photos")).toBe(0);
  });

  it("입력칸에 쓰던 글이 있으면 고쳐 쓰기는 덮어쓰지 않는다: 쓰던 글 그대로, 말풍선과 이유는 남는다", async () => {
    await renderWait(rejectWith("too_long"));
    await send("아주 긴 말");
    await waitFor(() => expect(screen.getByRole("button", { name: "고쳐 쓰기" })).toBeTruthy());
    await act(async () => useDraftStore.setState({ draft: "새로 쓰던 글" }));
    await fireEvent.press(screen.getByRole("button", { name: "고쳐 쓰기" }));
    expect(useDraftStore.getState().draft).toBe("새로 쓰던 글");
    expect(screen.getByLabelText("나: 아주 긴 말")).toBeTruthy();
    expect(screen.getByRole("button", { name: "고쳐 쓰기" })).toBeTruthy();
  });

  it("모르는 이유 코드는 그대로 '다시 보내기'", async () => {
    await renderWait(rejectWith("something_new"));
    await send("보낼 말");
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "고쳐 쓰기" })).toBeNull();
  });

  it("이유 코드가 없으면 '다시 보내기'", async () => {
    await renderWait(rejectWith(undefined));
    await send("보낼 말");
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
  });

  it("기록을 다시 열면 멈춘 말은 '멈췄어요'로 보인다 (서버가 기억한다)", async () => {
    const app = createTestApp({
      handlers: {
        "GET /api/me": { body: ME },
        "GET /api/chat/history": {
          body: { messages: [{ eventId: "e1", atMs: Date.now(), event: { type: "user", text: "멈출 말", clientMessageId: "c1", stopped: true } }] },
        },
      },
    });
    await renderWithApp(<Screen />, app, { me: ME });
    await waitFor(() => expect(screen.getByText("멈췄어요")).toBeTruthy());
  });
});
