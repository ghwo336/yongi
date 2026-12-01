import type { ChatHistoryItem, StoredChatEvent } from "@yongi/shared";
import type { ReactElement } from "react";
import { act, waitFor } from "@testing-library/react-native";
import type { MockHandler } from "./mock-api";
import { meReply } from "./mock-api";
import { createTestApp, renderWithApp } from "./render";
import type { SseFrame, SseRequest, SseTransport } from "../lib/sse";

export const ME = meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true });

/** 대화 시험 틀: 기록을 주고, 스트림 한 줄에 사건을 나중에 밀어 넣을 수 있다. 보내기(POST)는 아무 일 없이 끝난다. */
export async function renderChatHarness(ui: ReactElement, options: { history?: ChatHistoryItem[]; handlers?: Record<string, MockHandler> } = {}) {
  let deliver: ((frame: SseFrame) => void) | undefined;
  const requests: SseRequest[] = [];
  const sse: SseTransport = (request, onFrame) => {
    requests.push(request);
    if (request.method === "GET") deliver = onFrame;
    return new Promise<void>(() => undefined);
  };
  const app = createTestApp({
    sse,
    handlers: {
      "GET /api/me": { body: ME },
      "GET /api/chat/history": { body: { messages: options.history ?? [] } },
      ...options.handlers,
    },
  });
  const view = await renderWithApp(ui, app, { me: ME });
  let seq = 100;
  /** 스트림으로 저장된 사건 하나가 온다 */
  const push = async (event: StoredChatEvent, eventId?: string): Promise<void> => {
    seq += 1;
    await waitFor(() => expect(deliver).toBeDefined()); // 기록을 받은 뒤에 스트림이 붙는다
    await act(async () => {
      deliver?.({ id: eventId ?? "e" + String(seq), data: JSON.stringify(event) });
      // 쿼리 캐시의 알림은 다음 틱에 구독자에게 간다
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  };
  return { app, push, requests, ...view };
}

export const item = (eventId: string, event: ChatHistoryItem["event"]): ChatHistoryItem => ({ eventId, atMs: 1, event });
