import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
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
