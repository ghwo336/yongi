import { API_ROUTES, AppError } from "@yongi/shared";
import type { ServiceId, SignResult } from "@yongi/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { hasPendingIdempotencyKey } from "../../lib/idempotency";
import { runKeyed } from "../../lib/keyed";
import { useServices } from "../../lib/services";
import { resetSendMessageState } from "../chat/hooks/use-send-message";
import { useConfirmComplete } from "../errands/hooks/use-errand-actions";

/** `POST /perms/:serviceId/complete { result }` (한도 서명 판정). 응답의 perm으로 내 권한 캐시를 고치는 일은 내 권한 단계에서. */
export function usePermsComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (serviceId: ServiceId, result: SignResult) => {
      // 한 번 누른 판정은 같은 키: 응답을 못 받으면 한 번만 같은 키로 다시 묻는다 (서버가 첫 결과를 돌려준다)
      const done = await runKeyed("perms-complete:" + serviceId + ":" + JSON.stringify(result), (key) => api.call(API_ROUTES.permsComplete, { params: { serviceId }, body: { result }, idempotencyKey: key }));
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
      const done = await runKeyed("pause-complete:" + JSON.stringify(result), (key) => api.call(API_ROUTES.permsPauseComplete, { body: { result }, idempotencyKey: key }));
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
  return useCallback(() => runKeyed("delete-account-prepare", (key) => api.call(API_ROUTES.meDeletePrepare, { idempotencyKey: key })), [api]);
}

/**
 * `DELETE /me { result }` (204). 성공하면 이 기기의 세션 토큰을 지우고 쿼리 캐시를 비운다. 이동(Start로 replace)은 부르는 쪽이 한다.
 * 서버가 오류로 답했으면 아무것도 지우지 않는다. 응답을 네트워크 오류로 못 받으면 같은 키로 한 번만 다시 묻는다.
 * 첫 요청이 서버에 닿아 계정을 지웠다면 서버는 세션을 모두 거두므로, 다시 묻는 요청은 세션 거절(AUTH_REQUIRED)로 돌아온다:
 * 응답을 잃은 뒤(같은 호출 안의 다시 묻기, 또는 사람이 다시 눌러 이어진 같은 키)에 온 이 거절만 첫 요청의 성공으로 읽는다. 그 밖의 거절은 오류다.
 */
export function useDeleteAccount() {
  const { api, session } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (result: SignResult) => {
      const operation = "delete-account:" + JSON.stringify(result);
      const carried = hasPendingIdempotencyKey(operation); // 앞선 누름이 응답을 못 받고 끝났다
      let attempts = 0;
      try {
        await runKeyed(operation, (key) => {
          attempts += 1;
          return api.call(API_ROUTES.meDelete, { body: { result }, idempotencyKey: key });
        });
      } catch (error) {
        if (!((carried || attempts >= 2) && error instanceof AppError && error.code === "AUTH_REQUIRED")) throw error;
      }
      await session.clear();
      queryClient.clear();
      resetSendMessageState();
    },
    [api, session, queryClient],
  );
}
