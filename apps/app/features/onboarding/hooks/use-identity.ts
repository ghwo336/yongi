import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { IdentityRequestBody } from "@yongi/shared";
import type { Me } from "../../me/hooks/use-me";
import { meKey } from "../../me/hooks/use-me";
import { useServices } from "../../../lib/services";

/** POST /identity/start → { message } (마루 KYC 로그인 문장). */
export function useIdentityStart() {
  const { api } = useServices();
  return useMutation({ mutationFn: () => api.call(API_ROUTES.identityStart) });
}

/** POST /identity/signin { message, signature } (서명한 문장으로 서버가 KYC에 로그인). */
export function useIdentitySignin() {
  const { api } = useServices();
  return useMutation({ mutationFn: (body: { message: string; signature: string }) => api.call(API_ROUTES.identitySignin, { body }) });
}

/** POST /identity/request { name, phone, birth } → sent | taken | signin. 입력값은 이 요청에만 싣고 어디에도 남기지 않는다. */
export function useIdentityRequest() {
  const { api } = useServices();
  return useMutation({ mutationFn: (body: IdentityRequestBody) => api.call(API_ROUTES.identityRequest, { body }) });
}

/** POST /identity/complete → verified | taken | expired | pending. verified면 useMe 캐시를 고친다. */
export function useIdentityComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.call(API_ROUTES.identityComplete),
    onSuccess: (result) => {
      if (result.status !== "verified") return;
      queryClient.setQueryData<Me>(meKey, (me) => (me ? { ...me, identity: result.identity } : me));
    },
  });
}
