import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { RequestBody } from "@yongi/shared";
import { resetSendMessageState } from "../../chat/hooks/use-send-message";
import { useServices } from "../../../lib/services";

/** POST /auth/pouchi/session. 응답의 세션 토큰을 secure-store에 저장한다 (structure.md "세션"). 파우치 창은 컨테이너가 먼저 연다. */
export function useLogin() {
  const { api, session } = useServices();
  return useMutation({
    mutationFn: async (body: RequestBody<typeof API_ROUTES.authPouchiSession>) => {
      const { sessionToken, user } = await api.call(API_ROUTES.authPouchiSession, { body });
      await session.set(sessionToken);
      return { user, sessionToken };
    },
  });
}

/**
 * POST /auth/logout, 이어서 파우치 로그아웃, 세션 지움, 캐시 비움 (verify.md). 서버 호출이 실패해도 이 기기의 세션은 지운다
 * (서버 세션은 스스로 만료된다). 오류는 던지지 않는다.
 */
export function useLogout() {
  const { api, session, pouchi, kyc } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await api.call(API_ROUTES.authLogout);
      } catch {
        // 이 기기 정리는 계속한다
      }
      try {
        await pouchi.logout();
      } catch {
        // 파우치 쪽이 이미 로그아웃이면 그대로 진행
      }
      void kyc.clear().catch(() => undefined); // KYC 쿠키 정리 (best effort, 기다리지 않는다)
      await session.clear();
      queryClient.clear();
      resetSendMessageState();
    },
  });
}
