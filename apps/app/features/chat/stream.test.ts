import type { ChatHistoryItem, StoredChatEvent } from "@yongi/shared";
import { createApiClient } from "../../lib/api";
import { SseHttpError } from "../../lib/sse";
import type { SseFrame, SseRequest, SseTransport } from "../../lib/sse";
import { createChatStreamController } from "./stream";
import { chatReducer, emptyChatState } from "./store/chat-state";
import type { ChatAction, ChatState } from "./store/chat-state";

const say = (messageId: string, text: string): StoredChatEvent => ({ type: "say", messageId, text });
const frame = (id: string, event: StoredChatEvent): SseFrame => ({ id, data: JSON.stringify(event) });
const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

function harness(history: (since: string) => ChatHistoryItem[]) {
  let state: ChatState = emptyChatState;
  const sinceCalls: string[] = [];
  const fetchImpl = jest.fn(async (url: string | URL | Request) => {
    const since = new URL(String(url)).searchParams.get("since") ?? "";
    sinceCalls.push(since);
    return new Response(JSON.stringify({ messages: history(since) }), { status: 200 });
  });
  const onAuthRequired = jest.fn();
  const api = createApiClient({ baseUrl: "https://api.example", getToken: () => "tok", onAuthRequired, fetchImpl: fetchImpl as unknown as typeof fetch });
  const requests: SseRequest[] = [];
  const scripts: ((request: SseRequest, onFrame: (f: SseFrame) => void) => Promise<void>)[] = [];
  const transport: SseTransport = (request, onFrame) => {
    requests.push(request);
    const script = scripts.shift();
    return script ? script(request, onFrame) : new Promise<void>(() => undefined);
  };
  const dispatch = (action: ChatAction) => {
    state = chatReducer(state, action);
  };
  const controller = createChatStreamController({ api, transport, getState: () => state, dispatch, sleep: async () => undefined });
  return { controller, onAuthRequired, requests, scripts, sinceCalls, getState: () => state, dispatch };
}

describe("대화 스트림", () => {
  it("스트림 사건 하나가 목록에 들어간다 (id 줄이 eventId)", async () => {
    const h = harness(() => []);
    h.scripts.push(async (_request, onFrame) => {
      onFrame(frame("e1", say("m1", "안녕하세용")));
      await new Promise<void>(() => undefined);
    });
    h.controller.start();
    await flush();
    expect(h.getState().items).toMatchObject([{ kind: "event", eventId: "e1", event: { type: "say", text: "안녕하세용" } }]);
    expect(h.requests[0]?.url).toBe("https://api.example/api/chat/stream");
    expect(h.requests[0]?.headers.Accept).toBe("text/event-stream");
    h.controller.stop();
  });

  it("끊긴 뒤 since로 빠진 것을 메우고 마지막 eventId로 다시 연결한다", async () => {
    const missed: ChatHistoryItem = { eventId: "e2", atMs: 2, event: say("m2", "끊긴 사이에 온 말") };
    const h = harness((since) => (since === "e1" ? [missed] : []));
    h.scripts.push(async (_request, onFrame) => {
      onFrame(frame("e1", say("m1", "첫 말")));
      throw new TypeError("network lost");
    });
    h.controller.start();
    await flush();
    expect(h.sinceCalls).toEqual(["e1"]);
    expect(h.getState().items.map((item) => item.eventId)).toEqual(["e1", "e2"]);
    expect(h.requests).toHaveLength(2);
    expect(h.requests[1]?.headers["Last-Event-ID"]).toBe("e2");
    h.controller.stop();
  });

  it("서버가 스트림을 닫아도 같은 길로 메우고 다시 붙는다", async () => {
    const h = harness(() => []);
    h.scripts.push(async (_request, onFrame) => onFrame(frame("e1", say("m1", "a"))));
    h.controller.start();
    await flush();
    expect(h.requests).toHaveLength(2);
    h.controller.stop();
  });

  it("겹쳐 와도 한 번만 들어간다", async () => {
    const h = harness((since) => (since === "e1" ? [{ eventId: "e1", atMs: 1, event: say("m1", "a") }] : []));
    h.scripts.push(async (_request, onFrame) => {
      onFrame(frame("e1", say("m1", "a")));
      throw new Error("x");
    });
    h.controller.start();
    await flush();
    expect(h.getState().items).toHaveLength(1);
    h.controller.stop();
  });

  it("세션 거절(401)이면 다시 붙지 않는다", async () => {
    const h = harness(() => []);
    h.scripts.push(async () => {
      throw new SseHttpError(401);
    });
    h.controller.start();
    await flush();
    expect(h.requests).toHaveLength(1);
    expect(h.onAuthRequired).toHaveBeenCalledTimes(1);
  });

  it("restart는 연결을 끊고 기록으로 메운 뒤 바로 다시 붙는다", async () => {
    const h = harness((since) => (since === "e1" ? [{ eventId: "e2", atMs: 2, event: say("m2", "b") }] : []));
    h.scripts.push(async (_request, onFrame) => {
      onFrame(frame("e1", say("m1", "a")));
      await new Promise<void>(() => undefined);
    });
    h.controller.start();
    await flush();
    h.controller.restart();
    await flush();
    expect(h.requests[0]?.signal.aborted).toBe(true);
    expect(h.getState().items.map((item) => item.eventId)).toEqual(["e1", "e2"]);
    expect(h.requests[1]?.headers["Last-Event-ID"]).toBe("e2");
    h.controller.stop();
  });
});
