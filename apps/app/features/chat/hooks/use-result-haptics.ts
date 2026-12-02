import { useEffect } from "react";
import { useServices } from "../../../lib/services";
import { onChatEvent } from "../events";

/**
 * 결과 진동은 이 한 곳 (feedback.md): 다녀옴 판정(`result`)은 성공, 막힘(`blocked`)과 못 감(`errand`의 failed)은 경고. 앱이 앞에 있을 때 어느 탭에서든 한 번.
 * 탭 레이아웃에서 한 번만 부른다. 컨테이너는 결과 진동을 내지 않는다 (누름 진동 impact light만 useCardAction).
 */
export function useResultHaptics(): void {
  const { haptics } = useServices();
  useEffect(
    () =>
      onChatEvent((event) => {
        if (event.type === "result") haptics.success();
        else if (event.type === "blocked") haptics.warning();
        else if (event.type === "errand" && event.errand.status === "failed") haptics.warning(); // 못 감 판정 (feedback.md)
      }),
    [haptics],
  );
}
