import { API_ROUTES } from "@yongi/shared";
import type { ServiceId, SignResult } from "@yongi/shared";
import { useCallback } from "react";
import { useServices } from "../../lib/services";
import { useConfirmComplete } from "../errands/hooks/use-errand-actions";

/** `POST /perms/:serviceId/complete { result }` (한도 서명 판정). 응답의 perm으로 내 권한 캐시를 고치는 일은 내 권한 단계에서. */
export function usePermsComplete() {
  const { api } = useServices();
  return useCallback((serviceId: ServiceId, result: SignResult) => api.call(API_ROUTES.permsComplete, { params: { serviceId }, body: { result } }), [api]);
}

/** `POST /perms/pause/complete { result }` (다시 깨우기 서명 판정) */
export function usePauseComplete() {
  const { api } = useServices();
  return useCallback((result: SignResult) => api.call(API_ROUTES.permsPauseComplete, { body: { result } }), [api]);
}

export { useConfirmComplete };
