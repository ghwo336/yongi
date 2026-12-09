import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { PeerEvent, PeerListTab, PeerThreadDetail } from "@yongi/shared";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useServices } from "../../../lib/services";
import { createPeerStreamController } from "../stream";

/** 용이끼리 읽기 캐시의 뿌리 키: 이것 하나로 목록, 점, 이야기를 한꺼번에 다시 읽는다. */
export const PEER = "peer" as const;
export const peerThreadsKey = (tab: PeerListTab) => [PEER, "threads", tab] as const;
export const peerThreadKey = (id: string) => [PEER, "thread", id] as const;
export const peerNeedsKey = [PEER, "needs"] as const;

/** 목록 (`GET /peer/threads?status&cursor`, 무한 목록). 탭마다 캐시. 말과 상태 사건은 `usePeerSync`가 다시 읽게 한다. */
export function usePeerThreads(tab: PeerListTab) {
  const { api } = useServices();
  return useInfiniteQuery({
    queryKey: peerThreadsKey(tab),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.call(API_ROUTES.peerThreadsList, { query: { status: tab, ...(pageParam !== undefined ? { cursor: pageParam } : {}) } }),
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** 메뉴바 점: 진행 중에 내 확인 필요가 하나라도 있나. 읽기에 실패하면 점을 켜지 않는다. */
export function usePeerNeeds(): boolean {
  const { api } = useServices();
  const query = useQuery({
    queryKey: peerNeedsKey,
    queryFn: async () => (await api.call(API_ROUTES.peerThreadsList, { query: { status: "live" } })).needsYou,
  });
  return query.data === true;
}

/** 이야기 하나 (`GET /peer/threads/:id`). 새 말은 `usePeerSync`가 캐시에 바로 붙인다. */
export function usePeerThread(id: string) {
  const { api } = useServices();
  return useQuery({ queryKey: peerThreadKey(id), queryFn: () => api.call(API_ROUTES.peerThreadGet, { params: { id } }) });
}

/** 사건 하나를 캐시에 맞춘다: 열린 이야기에는 새 말을 붙이고(같은 id는 한 번만) 상태를 바꾸고, 목록과 점은 다시 읽는다. */
export function applyPeerEvent(queryClient: QueryClient, event: PeerEvent): void {
  queryClient.setQueryData<PeerThreadDetail>(peerThreadKey(event.threadId), (detail) => {
    if (detail === undefined) return detail;
    const message = event.message;
    const added = message !== undefined && !detail.messages.some((m) => m.id === message.id);
    return {
      ...detail,
      thread: {
        ...detail.thread,
        ...(event.status !== undefined ? { status: event.status } : {}),
        ...(message !== undefined ? { lastMessage: { from: message.from, text: message.text, atMs: message.atMs }, updatedAtMs: message.atMs } : {}),
      },
      messages: added ? [...detail.messages, message] : detail.messages,
    };
  });
  // 요약 칸의 "상태" 줄은 서버가 정한 글이라 이야기를 다시 읽어 맞춘다 (상태가 바뀐 때만)
  if (event.status !== undefined) void queryClient.invalidateQueries({ queryKey: peerThreadKey(event.threadId), refetchType: "active" });
  void queryClient.invalidateQueries({ queryKey: [PEER, "threads"] });
  void queryClient.invalidateQueries({ queryKey: peerNeedsKey });
}

/**
 * 용이끼리 스트림을 붙들고 사건으로 읽기 캐시를 맞춘다 (peer-list.md "실시간", 메뉴바 점). 탭 틀에서 한 번만 부른다.
 * 앱이 앞으로 올 때 다시 붙고, 끊겼다 붙으면 전부 다시 읽는다 (이어받기가 없다).
 */
export function usePeerSync(): void {
  const { api, sse } = useServices();
  const queryClient = useQueryClient();
  useEffect(() => {
    const controller = createPeerStreamController({
      api,
      transport: sse,
      onEvent: (event) => applyPeerEvent(queryClient, event),
      onReconnect: () => void queryClient.invalidateQueries({ queryKey: [PEER] }),
    });
    controller.start();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      controller.restart();
      void queryClient.invalidateQueries({ queryKey: [PEER] }); // 꺼져 있는 동안 놓친 것은 이어받기가 없어 다시 읽는다
    });
    return () => {
      subscription.remove();
      controller.stop();
    };
  }, [api, sse, queryClient]);
}
