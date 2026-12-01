import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { Me } from "../../me/hooks/use-me";
import { meKey } from "../../me/hooks/use-me";
import { useServices } from "../../../lib/services";

/** POST /identity/start → { url }. */
export function useIdentityStart() {
  const { api } = useServices();
  return useMutation({ mutationFn: () => api.call(API_ROUTES.identityStart) });
}

/** POST /identity/complete { result } → { identity }. 응답으로 useMe 캐시를 고친다. */
export function useIdentityComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (result: Record<string, string>) => api.call(API_ROUTES.identityComplete, { body: { result } }),
    onSuccess: ({ identity }) => {
      queryClient.setQueryData<Me>(meKey, (me) => (me ? { ...me, identity } : me));
    },
  });
}
