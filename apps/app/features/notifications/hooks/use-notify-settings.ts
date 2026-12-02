import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { API_ROUTES } from "@yongi/shared";
import type { NotifySettings } from "@yongi/shared";
import { useServices } from "../../../lib/services";

export const notifyKey = ["notify-settings"] as const;
export type NotifyKey = "storeAccepted" | "done" | "failed" | "subscriptionReminder";

/** `GET /notifications/settings`. */
export function useNotifySettings() {
  const { api } = useServices();
  return useQuery({ queryKey: notifyKey, queryFn: () => api.call(API_ROUTES.notificationsGet) });
}

/**
 * `PATCH /notifications/settings { <키>: 값 }`. 돈과 무관한 설정이라 낙관적으로 바로 바꾸고 실패하면 원래 값으로 되돌린다 (principles.md 4).
 * 같은 키를 빨리 여러 번 누르면 진행 중 PATCH가 끝난 뒤 마지막 값만 한 번 더 보낸다.
 */
export function useUpdateNotifySettings() {
  const { api } = useServices();
  const queryClient = useQueryClient();
  const inflight = useRef(new Map<NotifyKey, { next?: boolean }>()).current;
  const mutation = useMutation({
    mutationFn: ({ key, value }: { key: NotifyKey; value: boolean }) => api.call(API_ROUTES.notificationsPatch, { body: { [key]: value } }),
  });

  return async (key: NotifyKey, value: boolean): Promise<void> => {
    const before = queryClient.getQueryData<NotifySettings>(notifyKey);
    queryClient.setQueryData<NotifySettings>(notifyKey, (settings) => (settings ? { ...settings, [key]: value } : settings));
    const pending = inflight.get(key);
    if (pending) {
      pending.next = value; // 끝난 뒤 마지막 값 하나만 보낸다
      return;
    }
    const entry: { next?: boolean } = {};
    inflight.set(key, entry);
    try {
      let sending = value;
      for (;;) {
        await mutation.mutateAsync({ key, value: sending });
        if (entry.next === undefined || entry.next === sending) break;
        sending = entry.next;
        delete entry.next;
      }
    } catch {
      // 실패: 이 줄만 원래 값으로 (그 사이 바꾼 다른 줄은 그대로)
      if (before) queryClient.setQueryData<NotifySettings>(notifyKey, (settings) => (settings ? { ...settings, [key]: before[key] } : settings));
    } finally {
      inflight.delete(key);
    }
  };
}
