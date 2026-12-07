import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { ServiceId } from "@yongi/shared";
import { useCallback } from "react";
import { forgetIdempotencyKey, idempotencyKeyFor } from "../../../lib/idempotency";
import { askAgainOnceOnNetworkError } from "../../../lib/retry";
import { useServices } from "../../../lib/services";

/** `GET /perms/:serviceId` (아직 안 켠 서비스면 서버 기본 한도). 화면에 찍히는 글은 `text`. */
export function usePerm(serviceId: ServiceId | undefined) {
  const { api } = useServices();
  return useQuery({ queryKey: ["perm", serviceId], queryFn: serviceId === undefined ? skipToken : () => api.call(API_ROUTES.permsGet, { params: { serviceId } }) });
}

/**
 * `POST /perms/:serviceId/prepare` (서명 지시를 받는다). 응답을 네트워크 오류로 못 받았을 때만 한 번 같은 키로 다시 묻는다
 * (CLAUDE.md 9의 예외). 서버가 오류로 답했으면 다시 보내지 않는다.
 */
export function usePermsPrepare() {
  const { api } = useServices();
  return useCallback(
    async (serviceId: ServiceId, body: { enabled?: boolean; perTxCap?: string; periodLimit?: string; windowSec?: number; expiresAtMs?: number } = { enabled: true }) => {
      const operation = "perms-prepare:" + serviceId + ":" + JSON.stringify(body); // 다른 내용(켜기, 끄기)은 다른 키
      const key = idempotencyKeyFor(operation);
      try {
        const result = await askAgainOnceOnNetworkError(() => api.call(API_ROUTES.permsPrepare, { params: { serviceId }, body, idempotencyKey: key }));
        forgetIdempotencyKey(operation);
        return result;
      } catch (error) {
        if (!(error instanceof Error && error.name === "ApiNetworkError")) forgetIdempotencyKey(operation);
        throw error;
      }
    },
    [api],
  );
}

/** `GET /perms` (내 권한 탭). 화면에 올 때마다 다시 읽는 것은 화면이 한다. 결제 사건이 오면 `useErrandSync`가 무효화한다. */
export const permsKey = ["perms"] as const;
export function usePerms() {
  const { api } = useServices();
  return useQuery({ queryKey: permsKey, queryFn: () => api.call(API_ROUTES.permsList) });
}

/** `POST /perms/pause/cancel` (서버만 걸린 멈춤을 서명 없이 푼다: PausedHalf "다시 켜기"). 끝나면 내 권한을 다시 읽는다. */
export function useServerUnpause() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(async () => {
    const result = await api.call(API_ROUTES.permsPauseCancel);
    void queryClient.invalidateQueries({ queryKey: permsKey });
    return result;
  }, [api, queryClient]);
}
