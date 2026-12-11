import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { DisputeReason, NotMetChoice, PhotoRef } from "@yongi/shared";
import { useCallback } from "react";
import { forgetIdempotencyKey, idempotencyKeyFor } from "../../../lib/idempotency";
import { uploadPart } from "../../../lib/photos";
import type { PickedPhoto } from "../../../lib/photos";
import { useServices } from "../../../lib/services";

export const dealKey = (id: string) => ["market", "deal", id] as const;
export const mineKey = ["market", "mine"] as const;
export const reputationKey = ["market", "reputation"] as const;

/** `GET /market/deals/:id` (이의 시트의 매물 제목과 상태). 한계 가격은 어떤 응답에도 없다. */
export function useDeal(id: string | undefined) {
  const { api } = useServices();
  return useQuery({ queryKey: dealKey(id ?? ""), queryFn: id === undefined ? skipToken : () => api.call(API_ROUTES.marketDealGet, { params: { id } }) });
}

/** `GET /market/mine` (내 중고 거래 세 목록). */
export function useMarketMine() {
  const { api } = useServices();
  return useQuery({ queryKey: mineKey, queryFn: () => api.call(API_ROUTES.marketMine) });
}

/** `GET /market/me/reputation`. */
export function useReputation() {
  const { api } = useServices();
  return useQuery({ queryKey: reputationKey, queryFn: () => api.call(API_ROUTES.marketReputation) });
}

/**
 * 거래 버튼들 (건넸어, 받았어, 못 받았어, 못 만났어, 이의, 별점, 매물/구하기 내리기). 돈이 움직이는 것이 아니고 서명이 없다 (서버가 상태를 바꾼다).
 * 같은 버튼을 사람이 다시 누르면 같은 키 (waiting-and-failure.md). 서버가 답하면 키를 지운다. 자동 재시도 없음.
 */
export function useDealAction() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const run = useCallback(
    async <T,>(operation: string, send: (key: string) => Promise<T>): Promise<T> => {
      const key = idempotencyKeyFor(operation);
      try {
        const result = await send(key);
        forgetIdempotencyKey(operation);
        void queryClient.invalidateQueries({ queryKey: ["market"] });
        void queryClient.invalidateQueries({ queryKey: ["errands"] });
        return result;
      } catch (error) {
        if (!(error instanceof Error && error.name === "ApiNetworkError")) forgetIdempotencyKey(operation);
        throw error;
      }
    },
    [queryClient],
  );
  return {
    handed: (dealId: string) => run("deal-handed:" + dealId, (key) => api.call(API_ROUTES.marketDealHanded, { params: { id: dealId }, idempotencyKey: key })),
    received: (dealId: string) => run("deal-received:" + dealId, (key) => api.call(API_ROUTES.marketDealReceived, { params: { id: dealId }, idempotencyKey: key })),
    notReceived: (dealId: string) => run("deal-not-received:" + dealId, (key) => api.call(API_ROUTES.marketDealNotReceived, { params: { id: dealId }, idempotencyKey: key })),
    /** 판매자 "못 만났어" (Y-40): reschedule = 다시 잡기, cancel = 거래 접기(구매자에게 전액 환불). `round` = 보고 있던 거래의 rescheduleCount (서버 값과 다르면 서버는 아무것도 하지 않고 지금 거래를 돌려준다). 같은 선택을 사람이 다시 누르면 같은 키. 화면은 못 만났어 시트 (NotMetSheetContainer, DR-107). */
    notMet: (dealId: string, choice: NotMetChoice, round: number) => run("deal-not-met:" + dealId + ":" + choice + ":" + String(round), (key) => api.call(API_ROUTES.marketDealNotMet, { params: { id: dealId }, body: { choice, round }, idempotencyKey: key })),
    dispute: (dealId: string, body: { reason: DisputeReason; note?: string; photoIds?: string[] }) =>
      run("deal-dispute:" + dealId + ":" + JSON.stringify(body), (key) => api.call(API_ROUTES.marketDealDispute, { params: { id: dealId }, body, idempotencyKey: key })),
    rate: (dealId: string, stars: 1 | 2 | 3 | 4 | 5) => run("deal-rate:" + dealId, (key) => api.call(API_ROUTES.marketDealRate, { params: { id: dealId }, body: { stars }, idempotencyKey: key })),
    withdrawListing: (id: string) => run("listing-withdraw:" + id, (key) => api.call(API_ROUTES.marketListingWithdraw, { params: { id }, idempotencyKey: key })),
    withdrawWant: (id: string) => run("want-withdraw:" + id, (key) => api.call(API_ROUTES.marketWantWithdraw, { params: { id }, idempotencyKey: key })),
  };
}

/** `POST /market/photos` (multipart `file`). 사진은 이미 JPEG로 바뀌어 있다. 서버가 줄이고 위치 정보를 지운다. */
export function useUploadPhoto() {
  const { api } = useServices();
  return useMutation({
    mutationFn: async (photo: PickedPhoto): Promise<PhotoRef> => {
      const form = new FormData();
      // Expo fetch가 읽는 파일 칸 (lib/photos uploadPart)
      form.append("file", uploadPart(photo));
      return api.call(API_ROUTES.marketPhotos, { formData: form });
    },
  });
}

/**
 * 상대 막기와 풀기: 상대는 거래의 `peerRef`로만 가리킨다 (상대의 user id를 받지 않는다, Y-25). 지금 앱에는 막기 버튼이 있는 화면이 없어
 * 화면이 생기면 이 훅을 쓴다 (`POST /peer/blocks { peerRef }`, `DELETE /peer/blocks/:peerRef`).
 */
export function usePeerBlocks() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const refresh = (): void => void queryClient.invalidateQueries({ queryKey: ["market"] });
  return {
    block: async (peerRef: string): Promise<void> => {
      await api.call(API_ROUTES.peerBlocksAdd, { body: { peerRef } });
      refresh();
    },
    unblock: async (peerRef: string): Promise<void> => {
      await api.call(API_ROUTES.peerBlocksRemove, { params: { peerRef } });
      refresh();
    },
  };
}
