import { API_ROUTES } from "@yongi/shared";
import type { ServiceId, SignResult } from "@yongi/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useServices } from "../../lib/services";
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
