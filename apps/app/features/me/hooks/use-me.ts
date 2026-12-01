import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { RequestBody, ResponseBody } from "@yongi/shared";
import { useServices } from "../../../lib/services";

export const meKey = ["me"] as const;
export type Me = ResponseBody<typeof API_ROUTES.meGet>;

/** GET /me. 세션이 있을 때만 묻는다 (`enabled`). */
export function useMe(options: { enabled?: boolean } = {}) {
  const { api } = useServices();
  return useQuery({ queryKey: meKey, queryFn: () => api.call(API_ROUTES.meGet), enabled: options.enabled ?? true });
}

/** PATCH /me (종, 이름, 전화번호, verifyDeferred, wakeDeferred). 응답의 user로 useMe 캐시를 고친다. */
export function useUpdateMe() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RequestBody<typeof API_ROUTES.mePatch>) => api.call(API_ROUTES.mePatch, { body }),
    onSuccess: ({ user }) => {
      queryClient.setQueryData<Me>(meKey, (me) => (me ? { ...me, user } : me));
    },
  });
}
