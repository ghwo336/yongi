import { useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { RequestBody, ResponseBody } from "@yongi/shared";
import { useCallback } from "react";
import { forgetIdempotencyKey, idempotencyKeyFor } from "../../../lib/idempotency";
import { runKeyed } from "../../../lib/keyed";
import { askAgainOnceOnNetworkError } from "../../../lib/retry";
import { useServices } from "../../../lib/services";

export type ConfirmResult = ResponseBody<typeof API_ROUTES.errandsConfirm>;
export type ConfirmCompleteResult = ResponseBody<typeof API_ROUTES.errandsConfirmComplete>;
type SignResultBody = RequestBody<typeof API_ROUTES.errandsConfirmComplete>["result"];

/**
 * 같은 일을 같은 키로: 사람이 다시 누르면 같은 `Idempotency-Key`, 서버가 답하면(성공이든 오류든) 키를 지운다.
 * 응답을 네트워크 오류로 못 받았을 때만 한 번 자동으로 다시 묻는다 (CLAUDE.md 9의 예외). 그 밖의 자동 재시도는 없다.
 */
export const confirmOperation = (errandId: string, consentToken: string): string => "confirm:" + errandId + ":" + consentToken;

function useKeyed() {
  return useCallback(async <T>(operation: string, run: (key: string) => Promise<T>): Promise<T> => {
    const key = idempotencyKeyFor(operation);
    try {
      const result = await askAgainOnceOnNetworkError(() => run(key));
      forgetIdempotencyKey(operation);
      return result;
    } catch (error) {
      if (!(error instanceof Error && error.name === "ApiNetworkError")) forgetIdempotencyKey(operation);
      throw error;
    }
  }, []);
}

/** `POST /errands/:id/confirm` (결제와 전화의 유일한 입구). 확인 토큰은 서버가 준 것을 그대로 돌려보낸다. */
export function useConfirm() {
  const { api } = useServices();
  const keyed = useKeyed();
  return useCallback(
    (input: { errandId: string; consentToken: string; shared?: string[]; photoIds?: string[] }): Promise<ConfirmResult> =>
      keyed(confirmOperation(input.errandId, input.consentToken), (key) =>
        api.call(API_ROUTES.errandsConfirm, {
          params: { id: input.errandId },
          body: { consentToken: input.consentToken, ...(input.shared ? { shared: input.shared } : {}), ...(input.photoIds ? { photoIds: input.photoIds } : {}) },
          idempotencyKey: key,
        }),
      ),
    [api, keyed],
  );
}

/** `POST /errands/:id/confirm/complete`. 서버가 영수증으로 판정한다. 서명 결과(해시, 핸들)는 찾는 길일 뿐이다. */
export function useConfirmComplete() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const keyed = useKeyed();
  return useCallback(
    async (input: { errandId: string; result: SignResultBody; requestId?: string }): Promise<ConfirmCompleteResult> => {
      // 서명이 둘인 일은 서명마다 다른 키 (requestId)
      const result = await keyed("complete:" + input.errandId + (input.requestId !== undefined ? ":" + input.requestId : ""), (key) =>
        api.call(API_ROUTES.errandsConfirmComplete, { params: { id: input.errandId }, body: { result: input.result }, idempotencyKey: key }),
      );
      void queryClient.invalidateQueries({ queryKey: ["errands"] });
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      return result;
    },
    [api, keyed, queryClient],
  );
}

/** `POST /errands/:id/decline` */
export function useDecline() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  return useCallback(
    async (errandId: string) => {
      const result = await api.call(API_ROUTES.errandsDecline, { params: { id: errandId }, idempotencyKey: idempotencyKeyFor("decline:" + errandId) });
      forgetIdempotencyKey("decline:" + errandId);
      void queryClient.invalidateQueries({ queryKey: ["errands"] });
      return result;
    },
    [api, queryClient],
  );
}

/** `POST /errands/:id/resume` (한 번에 쓸 돈 막힘의 "한도 늘리기": 같은 심부름의 새 카드) */
export function useResume() {
  const { api } = useServices();
  return useCallback((errandId: string) => api.call(API_ROUTES.errandsResume, { params: { id: errandId } }), [api]);
}

/**
 * `POST /errands/:id/order-options` (주문 옵션 담기, DR-70): 서버가 새 견적으로 같은 카드의 값과 확인 토큰을 새로 낸다. 돈은 나가지 않는다.
 * 자동으로 다시 하지 않는다 (사람이 다시 담는다). 응답의 카드를 대화에서 같은 자리에 넣는 것은 쓰는 쪽이 한다.
 */
export function useSetOrderOptions() {
  const { api } = useServices();
  return useCallback((errandId: string, optionIds: string[]) => api.call(API_ROUTES.errandsOrderOptionsSet, { params: { id: errandId }, body: { optionIds } }), [api]);
}

/** `POST /errands/:id/rate` */
export function useRate() {
  const { api } = useServices();
  return useCallback((errandId: string, face: 1 | 2 | 3) => api.call(API_ROUTES.errandsRate, { params: { id: errandId }, body: { face } }), [api]);
}

/** `POST /errands/:id/cancel` (취소 시트 카드의 확인 토큰) */
export function useCancel() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const keyed = useKeyed();
  return useCallback(
    async (input: { errandId: string; consentToken: string }) => {
      const result = await keyed("cancel:" + input.errandId + ":" + input.consentToken, (key) =>
        api.call(API_ROUTES.errandsCancel, { params: { id: input.errandId }, body: { consentToken: input.consentToken }, idempotencyKey: key }),
      );
      void queryClient.invalidateQueries({ queryKey: ["errands"] });
      return result;
    },
    [api, keyed, queryClient],
  );
}

/** `POST /perms/pause/prepare { paused: false }` (막힘 카드 "다시 깨우기", 서명은 sign 화면) */
export function usePausePrepare() {
  const { api } = useServices();
  // 응답을 네트워크 오류로 못 받으면 같은 키로 한 번만 다시 묻는다 (서버가 첫 서명 지시를 돌려준다: 새 서명 요청이 아니다)
  return useCallback(
    async (paused: boolean) => {
      const result = await runKeyed("pause-prepare:" + String(paused), (key) => api.call(API_ROUTES.permsPausePrepare, { body: { paused }, idempotencyKey: key }));
      // 반대 방향 누름이 서버에 닿았으니, 응답을 잃어 남은 반대쪽 키는 옛 일의 것이다: 버린다 (다음 누름은 새 키)
      forgetIdempotencyKey("pause-prepare:" + String(!paused));
      return result;
    },
    [api],
  );
}

/** `POST /errands/:id/cancel/prepare` (취소 시트가 열릴 때 한 번. 응답을 네트워크 오류로 못 받으면 같은 키로 한 번 더). */
export function useCancelPrepare() {
  const { api } = useServices();
  const keyed = useKeyed();
  return useCallback(
    async (errandId: string, signal?: AbortSignal) => {
      const { card } = await keyed("cancel-prepare:" + errandId, (key) => api.call(API_ROUTES.errandsCancelPrepare, { params: { id: errandId }, idempotencyKey: key, ...(signal ? { signal } : {}) }));
      return card;
    },
    [api, keyed],
  );
}

/** `POST /errands/:id/answer` (고르는 줄 `pick`, 통화 중 질문 `answer`, 환불 들어옴 묻기). 응답은 `{ errand }`이고 다음 카드는 스트림으로 온다. */
export function useAnswer() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const keyed = useKeyed();
  return useCallback(
    async (errandId: string, optionId: string, questionId?: string, seatClass?: string, slot?: string) => {
      // 같은 답을 사람이 다시 누르면 같은 키 (waiting-and-failure.md "다시 시도"). 물음이 여럿이면 물음마다, 열차 등급, 식당 시간대가 다르면 그것마다 다른 키
      const result = await keyed("answer:" + errandId + ":" + (questionId ?? "") + ":" + optionId + (seatClass !== undefined ? ":" + seatClass : "") + (slot !== undefined ? "@" + slot : ""), (key) =>
        api.call(API_ROUTES.errandsAnswer, { params: { id: errandId }, body: { optionId, ...(questionId !== undefined ? { questionId } : {}), ...(seatClass !== undefined ? { seatClass } : {}), ...(slot !== undefined ? { slot } : {}) }, idempotencyKey: key }),
      );
      void queryClient.invalidateQueries({ queryKey: ["errands"] });
      return result;
    },
    [api, queryClient, keyed],
  );
}

/** `POST /calls/:callRef/hangup` ("그만 기다릴래", 204. 확인 창 없음). 끊음 확인은 서버가 스트림으로 알린다. */
export function useHangup() {
  const { api } = useServices();
  const keyed = useKeyed();
  return useCallback((callRef: string) => keyed("hangup:" + callRef, (key) => api.call(API_ROUTES.callsHangup, { params: { callRef }, idempotencyKey: key })), [api, keyed]);
}

/** `POST /calls/:callRef/handoff` ("내가 받을래"). 응답 `status`는 화면에 쓰지 않는다 (모양은 서버가 보낸 진행 카드). */
export function useHandoff() {
  const { api } = useServices();
  const keyed = useKeyed();
  return useCallback((callRef: string) => keyed("handoff:" + callRef, (key) => api.call(API_ROUTES.callsHandoff, { params: { callRef }, idempotencyKey: key })), [api, keyed]);
}

/** `POST /calls/:callRef/interject { text, clientMessageId }` (통화 중인 용이에게 전하기, 204). 같은 글을 다시 보내면 같은 clientMessageId. */
export function useInterject() {
  const { api } = useServices();
  return useCallback(
    (callRef: string, input: { text: string; clientMessageId: string }) =>
      api.call(API_ROUTES.callsInterject, { params: { callRef }, body: input, idempotencyKey: input.clientMessageId }),
    [api],
  );
}

/** `POST /suggestions/:id/accept` ("잡아 줘": 먼저 제안을 받아들인다). 이어서 확인 카드는 스트림으로 온다. */
export function useAcceptSuggestion() {
  const { api } = useServices();
  const keyed = useKeyed();
  return useCallback((id: string) => keyed("accept:" + id, (key) => api.call(API_ROUTES.suggestionsAccept, { params: { id }, idempotencyKey: key })), [api, keyed]);
}

/** `POST /suggestions/:id/dismiss` ("괜찮아", 204). */
export function useDismissSuggestion() {
  const { api } = useServices();
  return useCallback((id: string) => api.call(API_ROUTES.suggestionsDismiss, { params: { id } }), [api]);
}

/**
 * 구독 그만두기 (`POST /subscriptions/:id/cancel { consentToken }`): 카드의 `cancel` 동작이 `subscriptionId`를 실으면 심부름 취소 경로가 아니라
 * 이 경로로 간다. 같은 카드는 같은 키 (두 번 불러도 같은 결과).
 */
export function useSubscriptionCancel() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const keyed = useKeyed();
  return useCallback(
    async (input: { subscriptionId: string; consentToken: string }) => {
      const result = await keyed("subscription-cancel:" + input.subscriptionId + ":" + input.consentToken, (key) =>
        api.call(API_ROUTES.subscriptionsCancel, { params: { id: input.subscriptionId }, body: { consentToken: input.consentToken }, idempotencyKey: key }),
      );
      void queryClient.invalidateQueries({ queryKey: ["errands"] });
      void queryClient.invalidateQueries({ queryKey: ["perms"] });
      return result;
    },
    [api, queryClient, keyed],
  );
}

/** `POST /subscriptions/:id/cancel/prepare` (구독 그만두기 확인 카드. 앱이 먼저 묻는 길이 생기면 쓴다). */
export function useSubscriptionCancelPrepare() {
  const { api } = useServices();
  return useCallback(async (subscriptionId: string) => (await api.call(API_ROUTES.subscriptionsCancelPrepare, { params: { id: subscriptionId } })).card, [api]);
}
