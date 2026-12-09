import { useQuery } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useServices } from "../../../lib/services";

export const optionDetailKey = (errandId: string, optionId: string) => ["errand", errandId, "option", optionId] as const;

/**
 * 후보 줄의 세부 시트 글 (`GET /errands/:id/options/:optionId`, DR-63). 열 때마다 서버가 연결의 값을 새로 읽는다 (자리와 값이 바뀔 수 있어
 * 캐시를 남기지 않는다). 읽기뿐이라 자동 재시도는 하지 않는다 (실패하면 시트는 글 없이 비어 있고 닫으면 된다).
 */
export function useOptionDetail(errandId: string, optionId: string) {
  const { api } = useServices();
  return useQuery({
    queryKey: optionDetailKey(errandId, optionId),
    queryFn: ({ signal }) => api.call(API_ROUTES.errandsOptionDetail, { params: { id: errandId, optionId }, signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
}

export const orderOptionsKey = (errandId: string) => ["errand", errandId, "order-options"] as const;

/**
 * 주문 옵션 시트 글 (`GET /errands/:id/order-options`, OrderDetail 보드, DR-70). 열 때마다 서버가 연결의 값으로 새로 읽는다 (캐시를 남기지 않는다).
 * 읽기뿐이라 자동 재시도는 하지 않는다.
 */
export function useOrderOptions(errandId: string) {
  const { api } = useServices();
  return useQuery({
    queryKey: orderOptionsKey(errandId),
    queryFn: ({ signal }) => api.call(API_ROUTES.errandsOrderOptions, { params: { id: errandId }, signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
}
