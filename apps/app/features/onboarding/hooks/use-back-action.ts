import { useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { BackHandler } from "react-native";

type RemoveEvent = { data: { action: { type: string } }; preventDefault: () => void };
type RemovableNavigation = { addListener(name: "beforeRemove", listener: (event: RemoveEvent) => void): () => void };

/**
 * 가입 화면의 뒤로 규칙 (navigation.md "가입 화면에서 뒤로"). 이 화면에서 안드로이드 뒤로와 iOS 쓸기, 머리의 뒤로는 모두 `handler`가 된다
 * (Verify = 로그아웃 후 Start, Notify, Wake = 나중에, PickGate, Waking = 아무 일 없음).
 * - 안드로이드 뒤로: 화면이 앞에 있을 때만 (`useFocusEffect`). 쌓인 다음 화면에서 눌러도 이 화면의 규칙이 먹지 않는다.
 * - 쓸기와 뒤로 동작: `beforeRemove`에서 GO_BACK, POP일 때만 막고 `handler`를 부른다. 가입이 끝나 스택을 비우는 동작(POP_TO_TOP),
 *   replace는 막지 않는다.
 */
export function useBackAction(handler: () => void, enabled = true): void {
  // expo-router의 기본 타입은 beforeRemove 사건 모양을 좁게 알아서 필요한 만큼만 다시 적는다
  const navigation = useNavigation() as unknown as RemovableNavigation;
  const latest = useRef(handler);
  latest.current = handler;

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        latest.current();
        return true;
      });
      return () => subscription.remove();
    }, [enabled]),
  );

  useEffect(() => {
    if (!enabled) return undefined;
    return navigation.addListener("beforeRemove", (event) => {
      const type = event.data.action.type;
      if (type !== "GO_BACK" && type !== "POP") return;
      event.preventDefault();
      latest.current();
    });
  }, [navigation, enabled]);
}
