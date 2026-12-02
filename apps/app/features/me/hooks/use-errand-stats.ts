import { useQuery } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import { useServices } from "../../../lib/services";

/** `GET /errands/stats` (나 화면의 "다녀온 심부름 N번"). 결제 사건이 오면 `useErrandSync`가 다시 읽게 한다. */
export function useErrandStats() {
  const { api } = useServices();
  return useQuery({ queryKey: ["errands", "stats"], queryFn: () => api.call(API_ROUTES.errandsStats) });
}
