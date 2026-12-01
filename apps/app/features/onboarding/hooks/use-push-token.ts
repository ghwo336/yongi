import { useMutation } from "@tanstack/react-query";
import { API_ROUTES } from "@yongi/shared";
import type { RequestBody } from "@yongi/shared";
import { useServices } from "../../../lib/services";

/** POST /push/token (204). */
export function usePushToken() {
  const { api } = useServices();
  return useMutation({ mutationFn: (body: RequestBody<typeof API_ROUTES.pushToken>) => api.call(API_ROUTES.pushToken, { body }) });
}
