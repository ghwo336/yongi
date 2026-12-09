import { Keyboard } from "react-native";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ChatHistoryItem, StoredChatEvent } from "@yongi/shared";
import { SseHttpError } from "../../../lib/sse";
import type { SseFrame, SseRequest, SseTransport } from "../../../lib/sse";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { resetSendMessageState } from "../hooks/use-send-message";
import { useOnlineStore } from "../../net/use-online";
import { OfflineBannerContainer } from "./OfflineBannerContainer";
import { useDraftStore } from "../store/draft-store";
import { useScrollStore } from "../store/scroll-store";
import { ChatHeaderContainer } from "./ChatHeaderContainer";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { ComposerContainer } from "./ComposerContainer";

const ME = meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true });
const say = (messageId: string, text: string): StoredChatEvent => ({ type: "say", messageId, text });
const frame = (id: string, event: StoredChatEvent): SseFrame => ({ id, data: JSON.stringify(event) });

function Screen() {
  return (
    <>
      <ChatHeaderContainer />
      <OfflineBannerContainer />
      <ChatThreadContainer />
      <ComposerContainer />
    </>
  );
}

type Script = (request: SseRequest, onFrame: (f: SseFrame) => void) => Promise<void>;

async function renderChat(options: { history?: (since: string | undefined) => ChatHistoryItem[]; streams?: Script[]; post?: Script } = {}) {
  const streams = [...(options.streams ?? [])];
  const requests: SseRequest[] = [];
  const sse: SseTransport = (request, onFrame) => {
    requests.push(request);
    if (request.method === "POST") return options.post ? options.post(request, onFrame) : Promise.resolve();
    const script = streams.shift();
    return script ? script(request, onFrame) : new Promise<void>(() => undefined);
  };
  const app = createTestApp({
    sse,
    handlers: {
      "GET /api/me": { body: ME },
      "GET /api/chat/history": ({ url }) => ({ body: { messages: (options.history ?? (() => []))(url.searchParams.get("since") ?? undefined) } }),
    },
  });
  const view = await renderWithApp(<Screen />, app, { me: ME });
  return { app, requests, ...view };
}

beforeEach(() => {
  useOnlineStore.setState({ online: true });
  useDraftStore.setState({ draft: "" });
  useScrollStore.setState({ atBottom: true });
});

describe("Home (대화 화면)", () => {
  it("빈 기록: 머리, 인사, 안내 글, 예시 셋, 입력창이 시안 글 그대로", async () => {
    const { app } = await renderChat();
    await waitFor(() => expect(screen.getByText("안녕하세용 호재님! 오늘은 뭐 다녀올까용?")).toBeTruthy());
    expect(screen.getByText("꽃용이")).toBeTruthy();
    expect(screen.getByText("이렇게 시켜 보세요")).toBeTruthy();
    for (const text of ["금요일 저녁 4명 고깃집 잡아 줘", "점심 늘 먹던 걸로 시켜 줘", "매주 월요일 아침 커피 구독해 줘"]) expect(screen.getByRole("button", { name: text })).toBeTruthy();
    expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy();
    expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "메뉴" })).not.toBeDisabled();
    expect(app.mockApi.requests.some((r) => r.key === "GET /api/chat/history")).toBe(true);
  });

  it("스트림 사건 하나가 목록에 들어가고, 빈 상태 안내는 사라진다", async () => {
    await renderChat({
      streams: [
        async (_request, onFrame) => {
          onFrame(frame("e1", say("m1", "도착했어용!")));
          await new Promise<void>(() => undefined);
        },
      ],
    });
    await waitFor(() => expect(screen.getByText("도착했어용!")).toBeTruthy());
    expect(screen.queryByText("이렇게 시켜 보세요")).toBeNull();
  });

  it("기록이 있으면 그 말이 먼저 그려지고 스트림은 마지막 eventId부터 이어받는다", async () => {
    const { requests } = await renderChat({
      history: () => [
        { eventId: "e1", atMs: 1, event: { type: "user", text: "안녕", clientMessageId: "c1" } },
        { eventId: "e2", atMs: 2, event: say("m2", "반가워용") },
      ],
    });
    await waitFor(() => expect(screen.getByText("반가워용")).toBeTruthy());
    expect(screen.getByText("안녕")).toBeTruthy();
    await waitFor(() => expect(requests.find((r) => r.method === "GET")?.headers["Last-Event-ID"]).toBe("e2"));
  });

  it("끊긴 뒤 since로 빠진 사건을 메우고 다시 붙는다", async () => {
    jest.useFakeTimers();
    try {
      const { requests, app } = await renderChat({
        history: (since) => (since === "e1" ? [{ eventId: "e2", atMs: 2, event: say("m2", "끊긴 사이에 온 말") }] : []),
        streams: [
          async (_request, onFrame) => {
            onFrame(frame("e1", say("m1", "첫 말")));
            throw new TypeError("network lost");
          },
        ],
      });
      // 다시 붙기 전 기다림(1초)은 가짜 시계로 넘긴다 (waitFor가 시계를 앞으로 돌린다)
      await waitFor(() => expect(screen.getByText("끊긴 사이에 온 말")).toBeTruthy(), { timeout: 10_000 });
      expect(screen.getByText("첫 말")).toBeTruthy();
      expect(app.mockApi.requests.filter((r) => r.key === "GET /api/chat/history" && r.query.since === "e1")).toHaveLength(1);
      const streamRequests = requests.filter((r) => r.method === "GET");
      expect(streamRequests).toHaveLength(2);
      expect(streamRequests[1]?.headers["Last-Event-ID"]).toBe("e2");
    } finally {
      jest.useRealTimers();
    }
  });

  it("예시를 누르면 바로 보낸다: 내 말풍선이 먼저 그려지고, 토큰이 묶여 오고, 저장된 말로 바뀐다", async () => {
    const { requests } = await renderChat({
      post: async (_request, onFrame) => {
        onFrame({ data: JSON.stringify({ type: "token", text: "네, " }) });
        onFrame({ data: JSON.stringify({ type: "token", text: "알아볼게용" }) });
        await new Promise((resolve) => setTimeout(resolve, 40));
        onFrame(frame("e9", say("m9", "네, 알아볼게용")));
        onFrame({ data: JSON.stringify({ type: "done", messageId: "m9" }) });
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "점심 늘 먹던 걸로 시켜 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "점심 늘 먹던 걸로 시켜 줘" }));
    await waitFor(() => expect(screen.getByText("네, 알아볼게용")).toBeTruthy());
    const post = requests.find((r) => r.method === "POST");
    expect(post?.url).toBe("https://api.test/api/chat/messages");
    expect(JSON.parse(post?.body ?? "{}")).toMatchObject({ text: "점심 늘 먹던 걸로 시켜 줘" });
    expect(screen.getAllByText("점심 늘 먹던 걸로 시켜 줘")).toHaveLength(1);
    expect(screen.getAllByText("네, 알아볼게용")).toHaveLength(1);
  });

  it("입력창: 글이 있으면 보내기 버튼, 보내면 입력칸이 비고 내 말풍선이 그려진다", async () => {
    const { requests } = await renderChat();
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "내일 점심도 늘 먹던 걸로");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("내일 점심도 늘 먹던 걸로")).toBeTruthy());
    expect(useDraftStore.getState().draft).toBe("");
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it("끊기면 대화 위에 띠가 나타나고, 이어지면 내려간다 (보드 글)", async () => {
    await renderChat();
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    expect(screen.queryByTestId("banner")).toBeNull();
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByText("인터넷이 끊겼어요. 다시 연결되면 이어서 할게용.")).toBeTruthy();
    await act(async () => useOnlineStore.setState({ online: true }));
    expect(screen.queryByTestId("banner")).toBeNull();
  });

  it("끊긴 동안은 보내지 않고 글은 입력칸에 남는다 (쌓아 두었다가 나중에 보내지 않는다)", async () => {
    const { requests } = await renderChat();
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    useOnlineStore.setState({ online: false });
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "예약해 줘");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(0);
    expect(useDraftStore.getState().draft).toBe("예약해 줘");
    await act(async () => useOnlineStore.setState({ online: true }));
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(0);
  });

  it("공백만 있으면 보내지 않는다", async () => {
    const { requests } = await renderChat();
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "   ");
    await fireEvent(screen.getByPlaceholderText("꽃용이에게 시키기"), "submitEditing");
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(0);
  });

  it("보내기가 실패하면 내 말풍선은 그대로, 그 아래 '답을 받지 못했어요 · 다시 보내기' (글을 입력칸에 되돌리지 않는다, 자동으로 다시 보내지 않는다, DR-90)", async () => {
    const { requests } = await renderChat({
      post: async () => {
        throw new TypeError("network lost");
      },
    });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "예약해 줘");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    expect(useDraftStore.getState().draft).toBe("");
    expect(screen.getAllByText("예약해 줘")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it("상세에서 온 맥락 심부름은 보내기가 닿을 때까지 지우지 않는다 (다시 보내기에도 붙는다)", async () => {
    let attempts = 0;
    const { requests } = await renderChat({
      post: async (_request, onFrame) => {
        attempts += 1;
        if (attempts === 1) throw new TypeError("network lost");
        onFrame({ data: JSON.stringify({ type: "done", stopped: true }) }); // 답이 끝났다는 신호 없이 닫힌 스트림은 실패로 본다
      },
    });
    useDraftStore.setState({ contextErrandId: "e9" });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "어떻게 됐어?");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    expect(useDraftStore.getState().contextErrandId).toBe("e9");
    await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(2));
    for (const post of requests.filter((r) => r.method === "POST")) expect(JSON.parse(String(post.body)).contextErrandId).toBe("e9");
    await waitFor(() => expect(useDraftStore.getState().contextErrandId).toBeUndefined());
  });

  it("다시 보내기는 같은 clientMessageId, 말풍선은 하나, 줄은 사라진다 (사람이 누를 때만)", async () => {
    let attempts = 0;
    const { requests } = await renderChat({
      post: async (_request, onFrame) => {
        attempts += 1;
        if (attempts === 1) throw new TypeError("network lost");
        onFrame({ data: JSON.stringify({ type: "done", stopped: true }) }); // 답이 끝났다는 신호 없이 닫힌 스트림은 실패로 본다
      },
    });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "다시 보낼 말");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(2));
    const ids = requests.filter((r) => r.method === "POST").map((r) => (JSON.parse(r.body ?? "{}") as { clientMessageId: string }).clientMessageId);
    expect(ids[0]).toBe(ids[1]);
    expect(screen.getAllByText("다시 보낼 말")).toHaveLength(1);
    await waitFor(() => expect(screen.queryByText("답을 받지 못했어요")).toBeNull());
  });

  it("네트워크 오류 뒤 같은 글을 사람이 다시 입력해 보내도 같은 clientMessageId (CLAUDE.md 9 예외, 말풍선은 하나)", async () => {
    let attempts = 0;
    const { requests } = await renderChat({
      post: async (_request, onFrame) => {
        attempts += 1;
        if (attempts === 1) throw new TypeError("network lost");
        onFrame({ data: JSON.stringify({ type: "done", stopped: true }) }); // 답이 끝났다는 신호 없이 닫힌 스트림은 실패로 본다
      },
    });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "다시 칠 말");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "다시 칠 말");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(2));
    const ids = requests.filter((r) => r.method === "POST").map((r) => (JSON.parse(r.body ?? "{}") as { clientMessageId: string }).clientMessageId);
    expect(ids[0]).toBe(ids[1]);
    expect(screen.getAllByText("다시 칠 말")).toHaveLength(1);
  });

  it("로그아웃(상태 초기화) 뒤에는 같은 글도 새 clientMessageId", async () => {
    const { requests } = await renderChat({
      post: async () => {
        throw new TypeError("network lost");
      },
    });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "초기화 시험");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("답을 받지 못했어요")).toBeTruthy());
    resetSendMessageState();
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "초기화 시험");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(2));
    const ids = requests.filter((r) => r.method === "POST").map((r) => (JSON.parse(r.body ?? "{}") as { clientMessageId: string }).clientMessageId);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("POST가 401이면 세션 거절로 알린다 (입력 중 글은 버린다, Q-30)", async () => {
    const { app } = await renderChat({
      post: async () => {
        throw new SseHttpError(401);
      },
    });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "세션 만료 시험");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(app.onAuthRequired).toHaveBeenCalledTimes(1));
    expect(useDraftStore.getState().draft).toBe("");
  });

  it("저장된 말이 오면 토큰 초안은 지워져 같은 글이 겹쳐 보이지 않는다", async () => {
    await renderChat({
      post: async (_request, onFrame) => {
        onFrame({ data: JSON.stringify({ type: "token", text: "초안 글" }) });
        await new Promise((resolve) => setTimeout(resolve, 40));
        onFrame(frame("e7", say("m7", "초안 글")));
        await new Promise<void>(() => undefined);
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "점심 늘 먹던 걸로 시켜 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "점심 늘 먹던 걸로 시켜 줘" }));
    await waitFor(() => expect(screen.getByText("초안 글")).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getAllByText("초안 글")).toHaveLength(1);
  });

  it("화면이 사라지면 진행 중인 보내기를 끊는다", async () => {
    let signal: AbortSignal | undefined;
    const view = await renderChat({
      post: async (request) => {
        signal = request.signal;
        await new Promise<void>(() => undefined);
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "점심 늘 먹던 걸로 시켜 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "점심 늘 먹던 걸로 시켜 줘" }));
    await waitFor(() => expect(signal).toBeDefined());
    await view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});

describe("키보드가 열린 대화 (ChatKeyboard, ChatKeyboardEmpty)", () => {
  /** 키보드 사건은 jest에서 일으킬 수 없어 듣는 쪽을 모은다 */
  function captureKeyboard(): (name: string) => void {
    const handlers: Record<string, (() => void)[]> = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
      (handlers[name] ??= []).push(listener as () => void);
      return { remove: () => undefined } as ReturnType<typeof Keyboard.addListener>;
    });
    return (name) => handlers[name]?.forEach((handler) => handler());
  }
  afterEach(() => jest.restoreAllMocks());

  it("닫힌 동안은 떠 있는 입력창(바닥에서 90), 열리면 키보드 바로 위 도킹에 목록은 입력창 줄 위에서 끝난다", async () => {
    const emit = captureKeyboard();
    await renderChat({ history: () => [{ eventId: "e1", atMs: 1, event: say("m1", "도착했어용!") }] });
    await waitFor(() => expect(screen.getByText("도착했어용!")).toBeTruthy());
    expect(screen.getByTestId("composer-dock")).toHaveStyle({ bottom: 90 });
    expect(screen.getByTestId("thread-clip")).not.toHaveStyle({ marginBottom: 64 });
    await act(async () => emit("keyboardWillShow"));
    expect(screen.queryByTestId("composer-dock")).toBeNull();
    expect(screen.getByTestId("composer-dock-open")).toHaveStyle({ bottom: 0, paddingTop: 4, paddingBottom: 8 });
    // 입력창 줄 높이 4 + 52 + 8 = 64 만큼 목록 칸이 비켜 서고, 넘치는 아래 빈 자리는 가려진다
    expect(screen.getByTestId("thread-clip-open")).toHaveStyle({ marginBottom: 64, overflow: "hidden" });
    expect(screen.getByText("도착했어용!")).toBeTruthy();
    await act(async () => emit("keyboardWillHide"));
    expect(screen.getByTestId("composer-dock")).toBeTruthy();
    expect(screen.queryByTestId("composer-dock-open")).toBeNull();
  });

  it("키보드가 열려도 입력칸은 다시 만들어지지 않는다 (다시 만들어지면 초점을 잃어 키보드가 바로 닫힌다)", async () => {
    const emit = captureKeyboard();
    await renderChat();
    const before = screen.getByPlaceholderText("꽃용이에게 시키기");
    await act(async () => emit("keyboardWillShow"));
    expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBe(before);
    await act(async () => emit("keyboardWillHide"));
    expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBe(before);
  });

  it("열려도 입력창 상태는 그대로: 빈 글이면 마이크, 글이 있으면 보내기 (ChatKeyboardEmpty는 마이크 유지)", async () => {
    const emit = captureKeyboard();
    await renderChat();
    await act(async () => emit("keyboardWillShow"));
    const mic = screen.getByRole("button", { name: "말로 시키기", hidden: true });
    expect(mic).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "내일 점심도 늘 먹던 걸로");
    expect(screen.getByDisplayValue("내일 점심도 늘 먹던 걸로")).toBeTruthy();
    expect(screen.getByRole("button", { name: "보내기" })).toBeTruthy();
  });
});

describe("대화 아래 흐림 (ChatBottomFade, DR-84): 맨 아래에서는 없고 위로 올려 볼 때만", () => {
  const scrollTo = (y: number) =>
    fireEvent.scroll(screen.getByTestId("message-list"), { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 300, height: 3000 }, layoutMeasurement: { width: 300, height: 800 } } });
  const history = () => [{ eventId: "e1", atMs: 1, event: say("m1", "도착했어용!") }];
  afterEach(() => jest.restoreAllMocks());

  it("키보드 닫힘: 흰 바탕 150은 늘 있고, 흐림 56은 맨 아래에서 투명, 4보다 위로 올리면 보이고, 돌아오면 다시 투명", async () => {
    await renderChat({ history });
    await waitFor(() => expect(screen.getByText("도착했어용!")).toBeTruthy());
    expect(screen.getByTestId("composer-fade")).toHaveStyle({ opacity: 0, height: 56 });
    await scrollTo(4);
    expect(screen.getByTestId("composer-fade")).toHaveStyle({ opacity: 0 });
    await scrollTo(120);
    await waitFor(() => expect(screen.getByTestId("composer-fade")).toHaveStyle({ opacity: 1 }));
    await scrollTo(0);
    await waitFor(() => expect(screen.getByTestId("composer-fade")).toHaveStyle({ opacity: 0 }));
  });

  it("키보드 열림: 입력창 위 흐림 24도 같은 규칙", async () => {
    const handlers: Record<string, (() => void)[]> = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
      (handlers[name] ??= []).push(listener as () => void);
      return { remove: () => undefined } as ReturnType<typeof Keyboard.addListener>;
    });
    await renderChat({ history });
    await waitFor(() => expect(screen.getByText("도착했어용!")).toBeTruthy());
    await act(async () => handlers.keyboardWillShow?.forEach((handler) => handler()));
    expect(screen.getByTestId("composer-fade-open")).toHaveStyle({ opacity: 0, height: 24 });
    await scrollTo(200);
    await waitFor(() => expect(screen.getByTestId("composer-fade-open")).toHaveStyle({ opacity: 1 }));
    await scrollTo(0);
    await waitFor(() => expect(screen.getByTestId("composer-fade-open")).toHaveStyle({ opacity: 0 }));
  });

  it("목록이 올라가 있다가 맨 아래로 돌아오면(새 글이 와서 내려간 경우 포함) 흐림이 사라진다", async () => {
    await renderChat({ history });
    await waitFor(() => expect(screen.getByText("도착했어용!")).toBeTruthy());
    await scrollTo(300);
    expect(useScrollStore.getState().atBottom).toBe(false);
    await scrollTo(0);
    expect(useScrollStore.getState().atBottom).toBe(true);
  });
});
