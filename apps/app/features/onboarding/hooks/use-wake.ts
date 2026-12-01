import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { AgentView, SignResult } from "@yongi/shared";
import type { Me } from "../../me/hooks/use-me";
import { meKey } from "../../me/hooks/use-me";
import { useServices } from "../../../lib/services";

/** POST /agent/wake/prepare { step? } → SignStep. step이 없으면 남은 단계 묶음. */
export function useWakePrepare() {
  const { api } = useServices();
  return useMutation({ mutationFn: (step?: AgentView["wakeSteps"][number]["id"]) => api.call(API_ROUTES.agentWakePrepare, { body: step ? { step } : {} }) });
}

/** POST /agent/wake/complete { result } → { agent }. 응답의 agent로 useMe 캐시를 고친다 (단계 상태가 바뀐다). */
export function useWakeComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (result: SignResult) => api.call(API_ROUTES.agentWakeComplete, { body: { result } }),
    onSuccess: ({ agent }) => {
      queryClient.setQueryData<Me>(meKey, (me) => (me ? { ...me, agent } : me));
    },
  });
}
