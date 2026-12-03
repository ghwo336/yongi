import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useServices } from "../../../lib/services";
import { emitChatEvent } from "../events";
import { createChatStreamController } from "../stream";
import { chatReducer, emptyChatState } from "../store/chat-state";
import type { ChatAction, ChatState } from "../store/chat-state";

export const chatKey = ["chat", "state"] as const;

/** 대화 캐시에 사건을 넣는다 (리듀서 한 곳, structure.md). */
export function useChatDispatch(): (action: ChatAction) => void {
  const queryClient = useQueryClient();
  return useCallback(
    (action) => {
      const before = queryClient.getQueryData<ChatState>(chatKey) ?? emptyChatState;
      const after = chatReducer(before, action);
      queryClient.setQueryData<ChatState>(chatKey, after);
      // 새로 들어온 사건만 알린다 (이미 있던 사건, 기록 이어받기는 알리지 않는다)
      if (action.type === "event" && after !== before) emitChatEvent(action.event);
    },
    [queryClient],
  );
}

/**
 * 기록(`GET /chat/history`)과 스트림(`GET /chat/stream`)을 합친 대화 상태 (structure.md `useChatItems`).
 * 처음 기록을 받으면 스트림을 붙이고, 끊기면 `since`로 메우고 다시 붙는다. 앱이 앞으로 올 때마다 같은 길로 이어받는다.
 * 카드 항목의 수명, busyKey는 카드 컨테이너와 함께 1b.
 */
export function useChatItems() {
  const { api, sse } = useServices();
  const queryClient = useQueryClient();
  const dispatch = useChatDispatch();

  const query = useQuery({
    queryKey: chatKey,
    queryFn: async (): Promise<ChatState> => {
      const { messages, nextCursor } = await api.call(API_ROUTES.chatHistory);
      const merged = chatReducer(queryClient.getQueryData<ChatState>(chatKey) ?? emptyChatState, { type: "history", messages });
      return chatReducer(merged, { type: "olderInit", ...(nextCursor !== undefined ? { nextCursor } : {}) });
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const loaded = query.isSuccess;

  useEffect(() => {
    if (!loaded) return;
    const controller = createChatStreamController({
      api,
      transport: sse,
      getState: () => queryClient.getQueryData<ChatState>(chatKey),
      dispatch,
    });
    controller.start();
    // 앱을 열 때 용이가 먼저 건 말(제안)을 한 번 더 읽는다 (calendar.md). 이미 기록에 있는 것은 합쳐진다. 실패해도 대화는 그대로
    void api
      .call(API_ROUTES.suggestionsList)
      .then(({ suggestions }) => dispatch({ type: "suggestions", suggestions }))
      .catch(() => undefined);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") controller.restart();
    });
    return () => {
      subscription.remove();
      controller.stop();
    };
  }, [loaded, api, sse, queryClient, dispatch]);

  return { status: query.status, state: query.data, refetch: query.refetch };
}

/**
 * 대화 위로 스크롤하면 옛 기록을 더 가져온다 (conversation.md "이어받기", `GET /chat/history?cursor`).
 * 한 번에 한 쪽만 부르고, 끝이면 부르지 않는다. 실패하면 조용히 멈추고 다시 위로 닿으면 다시 묻는다 (읽기라 자동 재시도 규칙과 무관하고, 사람이 다시 올릴 때만 부른다).
 */
export function useLoadOlderChat(): { loadOlder: () => void; loading: boolean } {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const dispatch = useChatDispatch();
  const inflight = useRef(false);
  const [loading, setLoading] = useState(false);
  const loadOlder = useCallback(() => {
    const cursor = queryClient.getQueryData<ChatState>(chatKey)?.olderCursor;
    if (cursor === undefined || inflight.current) return;
    inflight.current = true;
    setLoading(true);
    void api
      .call(API_ROUTES.chatHistory, { query: { cursor } })
      .then(({ messages, nextCursor }) => dispatch({ type: "olderPage", messages, ...(nextCursor !== undefined ? { nextCursor } : {}) }))
      .catch(() => undefined)
      .finally(() => {
        inflight.current = false;
        setLoading(false);
      });
  }, [api, queryClient, dispatch]);
  return { loadOlder, loading };
}

/**
 * 대화 상태 읽기 전용 (카드 컨테이너용). 스트림을 붙이지 않는다: 연결은 `useChatItems` 한 곳(대화 목록)만 가진다.
 * 상태는 같은 캐시 키의 리듀서 결과라 카드가 수명, busy를 바로 본다.
 */
export function useChatState(): ChatState | undefined {
  return useQuery<ChatState>({ queryKey: chatKey, queryFn: skipToken, staleTime: Infinity, gcTime: Infinity }).data;
}
