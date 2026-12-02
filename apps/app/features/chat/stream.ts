import { API_ROUTES, AppError, StoredChatEventSchema } from "@yongi/shared";
import type { ApiClient } from "../../lib/api";
import { SseHttpError } from "../../lib/sse";
import type { SseFrame, SseTransport } from "../../lib/sse";
import type { ChatAction, ChatState } from "./store/chat-state";

/** `since`로 한 번에 받는 상한 (서버 HISTORY_SINCE_LIMIT). 이만큼 왔으면 더 있을 수 있어 이어서 묻는다. */
const SINCE_PAGE = 500;
export const RECONNECT_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 15000];

export type ChatStreamDeps = {
  api: ApiClient;
  transport: SseTransport;
  getState: () => ChatState | undefined;
  dispatch: (action: ChatAction) => void;
  /** 시험에서 바꾼다. 기본은 setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  onConnection?: (state: "open" | "closed") => void;
};

export type ChatStreamController = {
  start(): void;
  stop(): void;
  /** 앱이 앞으로 올 때: 지금 연결을 끊고 기록으로 메운 뒤 바로 다시 연결한다. */
  restart(): void;
};

/**
 * 대화 스트림 한 줄을 붙들고, 끊기면 `GET /chat/history?since=<마지막 eventId>`로 메운 뒤 다시 연결한다
 * (structure.md "대화 스트림", conversation.md "이어받기"). 사건은 eventId로 멱등이라 겹쳐도 한 번만 들어간다.
 * 읽기 연결이라 자동으로 다시 붙는다. 결제, 전화 발신과는 상관없다 (CLAUDE.md 9).
 * 세션이 거절되면(401) 다시 붙지 않고 멈춘다 (api 클라이언트의 onAuthRequired가 앱을 Start로 보낸다).
 */
export function createChatStreamController(deps: ChatStreamDeps): ChatStreamController {
  // 기본 기다림은 stop과 restart가 바로 깨운다 (화면이 사라진 뒤 15초 타이머가 남지 않게)
  let wake: (() => void) | undefined;
  const defaultSleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, ms);
      function done(): void {
        clearTimeout(timer);
        wake = undefined;
        resolve();
      }
      wake = done;
    });
  const sleep = deps.sleep ?? defaultSleep;
  let generation = 0;
  let abort: AbortController | undefined;

  const handleFrame = (frame: SseFrame): void => {
    if (frame.id === undefined) return;
    let json: unknown;
    try {
      json = JSON.parse(frame.data);
    } catch {
      return;
    }
    const parsed = StoredChatEventSchema.safeParse(json);
    if (parsed.success) deps.dispatch({ type: "event", eventId: frame.id, event: parsed.data });
  };

  const fillGap = async (): Promise<void> => {
    for (;;) {
      const since = deps.getState()?.lastEventId;
      if (since === undefined) return;
      const { messages } = await deps.api.call(API_ROUTES.chatHistory, { query: { since } });
      if (messages.length === 0) return;
      deps.dispatch({ type: "history", messages });
      if (messages.length < SINCE_PAGE || deps.getState()?.lastEventId === since) return;
    }
  };

  const isAuthError = (error: unknown): boolean =>
    (error instanceof SseHttpError && error.status === 401) || (error instanceof AppError && error.code === "AUTH_REQUIRED");

  async function run(mine: number): Promise<void> {
    let attempt = 0;
    while (mine === generation) {
      try {
        await fillGap();
        if (mine !== generation) return;
        const controller = new AbortController();
        abort = controller;
        const { url, method, headers } = deps.api.streamRequest(API_ROUTES.chatStream, { lastEventId: deps.getState()?.lastEventId });
        deps.onConnection?.("open");
        await deps.transport({ url, method, headers, signal: controller.signal }, handleFrame);
        attempt = 0;
      } catch (error) {
        if (isAuthError(error)) {
          if (error instanceof SseHttpError) deps.api.notifyAuthRequired();
          deps.onConnection?.("closed");
          return;
        }
      }
      if (mine !== generation) return;
      deps.onConnection?.("closed");
      const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)] ?? 15000;
      attempt += 1;
      await sleep(delay);
    }
  }

  const begin = (): void => {
    generation += 1;
    void run(generation);
  };

  return {
    start() {
      begin();
    },
    stop() {
      generation += 1;
      abort?.abort();
      abort = undefined;
      wake?.();
    },
    restart() {
      abort?.abort();
      wake?.();
      begin();
    },
  };
}
