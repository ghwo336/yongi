import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useCallback, useEffect } from "react";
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
      const { messages } = await api.call(API_ROUTES.chatHistory);
      return chatReducer(queryClient.getQueryData<ChatState>(chatKey) ?? emptyChatState, { type: "history", messages });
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
 * 대화 상태 읽기 전용 (카드 컨테이너용). 스트림을 붙이지 않는다: 연결은 `useChatItems` 한 곳(대화 목록)만 가진다.
 * 상태는 같은 캐시 키의 리듀서 결과라 카드가 수명, busy를 바로 본다.
 */
export function useChatState(): ChatState | undefined {
  return useQuery<ChatState>({ queryKey: chatKey, queryFn: skipToken, staleTime: Infinity, gcTime: Infinity }).data;
}
