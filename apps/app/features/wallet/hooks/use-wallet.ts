import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useServices } from "../../../lib/services";

export const walletKey = ["wallet"] as const;

/** `GET /wallet` (잔액, 주소, 최근 돈 흐름, 테스트넷이면 테스트 돈 받기 미리 보기). 결제, 환불 사건이 오면 `useErrandSync`가 다시 읽게 한다. */
export function useWallet() {
  const { api } = useServices();
  return useQuery({ queryKey: walletKey, queryFn: () => api.call(API_ROUTES.walletGet) });
}

/** `POST /wallet/faucet` (테스트넷만, 금액은 서버 설정). 돈은 마루 faucet이 사용자 지갑으로 바로 보낸다. 성공하면 지갑을 다시 읽는다. 자동 재시도 없음. */
export function useFaucet() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.call(API_ROUTES.walletFaucet),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: walletKey }),
  });
}
