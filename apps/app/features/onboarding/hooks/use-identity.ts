import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { Me } from "../../me/hooks/use-me";
import { meKey } from "../../me/hooks/use-me";
import { useServices } from "../../../lib/services";

/**
 * POST /identity/complete { result: { attestationUid } } → { identity }. 응답으로 useMe 캐시를 고친다 (Y-29: 서버가 체인 증명으로만 판정).
 * 보내는 것은 증명 id뿐이다 (이름, 전화번호, 생년월일은 이 앱 안 KYC 호출에만 있다).
 */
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
