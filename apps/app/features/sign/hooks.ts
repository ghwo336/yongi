import { API_ROUTES } from "@yongi/shared";
import type { ServiceId, SignResult } from "@yongi/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { forgetIdempotencyKey } from "../../lib/idempotency";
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
      // 판정이 끝났다: 멈추기, 깨우기 누름에서 응답을 잃어 남은 키는 옛 일의 것이다
      forgetIdempotencyKey("pause-prepare:true");
      forgetIdempotencyKey("pause-prepare:false");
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
 * 응답을 잃은 뒤 세션 거절(AUTH_REQUIRED)이 오면 지워졌다고 단정하지 않는다: 지우기가 끝나 세션이 거두어진 것인지, 세션이 그냥 끝난 것인지
 * 구분할 코드가 아직 없다 (제안: scratchpad shared-proposal-server.md). 그래서 실패로 두고(기존 실패 길), 세션 거절 처리(Start로 보내 다시 로그인)가 이어진다.
 * 계정이 지워졌다면 다시 로그인할 때 알게 된다.
 */
export function useDeleteAccount() {
  const { api, session, kyc } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (result: SignResult) => {
      await runKeyed("delete-account:" + JSON.stringify(result), (key) => api.call(API_ROUTES.meDelete, { body: { result }, idempotencyKey: key }));
      void kyc.clear().catch(() => undefined); // KYC 쿠키 정리 (best effort, 기다리지 않는다)
      await session.clear();
      queryClient.clear();
      resetSendMessageState();
    },
    [api, session, kyc, queryClient],
  );
}
