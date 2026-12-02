import { API_ROUTES } from "@yongi/shared";
import type { ServiceId, SignResult } from "@yongi/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useServices } from "../../lib/services";
import { resetSendMessageState } from "../chat/hooks/use-send-message";
import { useConfirmComplete } from "../errands/hooks/use-errand-actions";

/** `POST /perms/:serviceId/complete { result }` (한도 서명 판정). 응답의 perm으로 내 권한 캐시를 고치는 일은 내 권한 단계에서. */
export function usePermsComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (serviceId: ServiceId, result: SignResult) => {
      const done = await api.call(API_ROUTES.permsComplete, { params: { serviceId }, body: { result } });
      void queryClient.invalidateQueries({ queryKey: ["perms"] }); // 내 권한 탭은 다시 읽은 체인 값으로 바뀐다
      void queryClient.invalidateQueries({ queryKey: ["perm", serviceId] });
      return done;
    },
    [api, queryClient],
  );
}

/** `POST /perms/pause/complete { result }` (다시 깨우기 서명 판정) */
export function usePauseComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (result: SignResult) => {
      const done = await api.call(API_ROUTES.permsPauseComplete, { body: { result } });
      void queryClient.invalidateQueries({ queryKey: ["perms"] });
      return done;
    },
    [api, queryClient],
  );
}

export { useConfirmComplete };

/** `POST /me/delete/prepare` (체인 멈춤 서명 지시를 받는다. 진행 중 심부름이 있으면 서버가 거절한다). */
export function useDeleteAccountPrepare() {
  const { api } = useServices();
  return useCallback(() => api.call(API_ROUTES.meDeletePrepare), [api]);
}

/**
 * `DELETE /me { result }` (204). 성공하면 이 기기의 세션 토큰을 지우고 쿼리 캐시를 비운다. 이동(Start로 replace)은 부르는 쪽이 한다.
 * 서버가 오류로 답했으면 아무것도 지우지 않는다.
 */
export function useDeleteAccount() {
  const { api, session } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (result: SignResult) => {
      await api.call(API_ROUTES.meDelete, { body: { result } });
      await session.clear();
      queryClient.clear();
      resetSendMessageState();
    },
    [api, session, queryClient],
  );
}
