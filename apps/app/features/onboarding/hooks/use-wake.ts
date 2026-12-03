import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { AgentView, SignResult } from "@yongi/shared";
import type { Me } from "../../me/hooks/use-me";
import { meKey } from "../../me/hooks/use-me";
import { runKeyed } from "../../../lib/keyed";
import { useServices } from "../../../lib/services";

/** POST /agent/wake/prepare { step? } → SignStep. step이 없으면 남은 단계 묶음. */
export function useWakePrepare() {
  const { api } = useServices();
  // 응답을 네트워크 오류로 못 받으면 같은 키로 한 번만 다시 묻는다 (서버가 첫 서명 지시를 돌려준다). 단계가 다르면 다른 일이다
  return useMutation({
    mutationFn: (step?: AgentView["wakeSteps"][number]["id"]) =>
      runKeyed("wake-prepare:" + (step ?? "all"), (key) => api.call(API_ROUTES.agentWakePrepare, { body: step ? { step } : {}, idempotencyKey: key })),
  });
}

/** POST /agent/wake/complete { result } → { agent }. 응답의 agent로 useMe 캐시를 고친다 (단계 상태가 바뀐다). */
export function useWakeComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (result: SignResult) =>
      runKeyed("wake-complete:" + JSON.stringify(result), (key) => api.call(API_ROUTES.agentWakeComplete, { body: { result }, idempotencyKey: key })),
    onSuccess: ({ agent }) => {
      queryClient.setQueryData<Me>(meKey, (me) => (me ? { ...me, agent } : me));
    },
  });
}
