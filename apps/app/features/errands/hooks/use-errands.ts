import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { ResponseBody } from "@yongi/shared";
import { useCallback } from "react";
import { useServices } from "../../../lib/services";

export type ErrandTab = "all" | "running" | "done" | "failed";
export type ErrandDetail = ResponseBody<typeof API_ROUTES.errandsGet>;

export const errandsKey = (tab: ErrandTab) => ["errands", tab] as const;
export const errandKey = (id: string) => ["errand", id] as const;

/** 내역 (`GET /errands?tab&cursor`, 무한 목록). 탭마다 캐시. 심부름 사건은 `useErrandSync`가 이 캐시를 다시 읽게 한다. */
export function useErrands(tab: ErrandTab) {
  const { api } = useServices();
  return useInfiniteQuery({
    queryKey: errandsKey(tab),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.call(API_ROUTES.errandsList, { query: { tab, ...(pageParam !== undefined ? { cursor: pageParam } : {}) } }),
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** 상세 (`GET /errands/:id`). 영수증 화면이 같은 캐시를 쓴다. */
export function useErrand(id: string) {
  const { api } = useServices();
  return useQuery({ queryKey: errandKey(id), queryFn: () => api.call(API_ROUTES.errandsGet, { params: { id } }) });
}

/** 내역에서 행을 누를 때 상세를 미리 읽는다 (캐시가 있으면 바로 그린다). */
export function usePrefetchErrand() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    (id: string) => void queryClient.prefetchQuery({ queryKey: errandKey(id), queryFn: () => api.call(API_ROUTES.errandsGet, { params: { id } }) }),
    [api, queryClient],
  );
}
