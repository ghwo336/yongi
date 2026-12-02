import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { onChatEvent } from "../events";

/**
 * 스트림 사건으로 읽기 캐시를 새로 맞춘다 (errands.md "실시간", wallet.md "실시간"): 심부름 사건(`errand`)이 오면
 * 내역 목록, 그 심부름 상세, 지갑을 다시 읽는다. 다녀옴, 막힘 판정도 같다. 탭 레이아웃에서 한 번만 부른다.
 */
export function useErrandSync(): void {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onChatEvent((event) => {
        if (event.type === "errand") {
          void queryClient.invalidateQueries({ queryKey: ["errands"] });
          void queryClient.invalidateQueries({ queryKey: ["errand", event.errand.id] });
          void queryClient.invalidateQueries({ queryKey: ["wallet"] });
          void queryClient.invalidateQueries({ queryKey: ["perms"] }); // 사용 막대 (perms.md "실시간")
        } else if (event.type === "result" || event.type === "blocked") {
          void queryClient.invalidateQueries({ queryKey: ["errands"] });
          void queryClient.invalidateQueries({ queryKey: ["wallet"] });
        }
      }),
    [queryClient],
  );
}
