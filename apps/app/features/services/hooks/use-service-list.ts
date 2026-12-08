import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useCallback, useRef, useState } from "react";
import { useServices } from "../../../lib/services";

export const serviceListKey = ["services"] as const;

/** `GET /services` (연결된 서비스). 이름이 `useServices`(앱 서비스 묶음)와 겹치지 않게 목록이라고 부른다. */
export function useServiceList() {
  const { api } = useServices();
  return useQuery({ queryKey: serviceListKey, queryFn: () => api.call(API_ROUTES.servicesList) });
}

/** `DELETE /connections/:id` (204). 성공하면 목록을 다시 읽는다. 자동 재시도 없음. */
export function useDisconnect() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (connectionId: string) => api.call(API_ROUTES.connectionsDelete, { params: { id: connectionId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: serviceListKey }),
  });
}

/**
 * 구글 연결 (services.md, calendar-expired.md): 기기 구글 로그인 창(PKCE) → `POST /connections/google/exchange` → 목록 다시 읽기.
 * 돌려주는 값: 연결됨 true, 창을 닫음/실패 false (화면은 그대로 두고 `connecting`만 푼다, 토스트 없음).
 * 인가 코드는 한 번만 쓸 수 있어 자동으로 다시 보내지 않는다. 사람이 다시 누르면 창부터 다시 연다.
 */
export function useConnectGoogle() {
  const { google, api } = useServices();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [connecting, setConnecting] = useState(false);
  const connect = useCallback(async (level?: "read" | "read_write"): Promise<boolean> => {
    if (running.current) return false; // 창이 떠 있는 동안 두 번 눌러도 한 번
    running.current = true;
    setConnecting(true);
    try {
      const auth = await google.authorize(level);
      if (auth === null) return false;
      await api.call(API_ROUTES.connectionsGoogleExchange, { body: auth });
      await queryClient.invalidateQueries({ queryKey: serviceListKey });
      return true;
    } catch {
      return false;
    } finally {
      running.current = false;
      setConnecting(false);
    }
  }, [google, api, queryClient]);
  return { connect, connecting };
}
