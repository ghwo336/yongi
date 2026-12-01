import { useFocusEffect, usePreventRemove } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { BackHandler } from "react-native";

/**
 * 가입 화면의 뒤로 규칙 (navigation.md "가입 화면에서 뒤로"). 이 화면에서 안드로이드 뒤로와 iOS 쓸기, 머리의 뒤로는 모두 `handler`가 된다
 * (Verify = 로그아웃 후 Start, Notify, Wake = 나중에, PickGate, Waking = 아무 일 없음).
 * - 쓸기와 뒤로 동작: `usePreventRemove`가 화면이 지워지는 것을 막고, 막은 동작이 GO_BACK, POP이면 `handler`를 부른다.
 *   그 밖의 동작(바깥에서 온 replace 등)은 막지 않고 그대로 이어서 한다 (`repeat`).
 * - 안드로이드 뒤로: 쌓인 이전 화면이 없어도(화면이 스택의 맨 아래) 앱이 닫히지 않게, 화면이 앞에 있을 때만(`useFocusEffect`) 직접 받는다.
 * 이 화면이 스스로 떠날 때(replace, dismissAll)는 먼저 돌려주는 `release()`를 부른다. 뒤에 다른 화면을 쌓는(push) 것은 떠나는 것이 아니다.
 */
export function useBackAction(handler: () => void, enabled = true): { release: () => void } {
  const latest = useRef(handler);
  latest.current = handler;
  const [released, setReleased] = useState(false);

  const disablePrevention = usePreventRemove(enabled && !released, ({ data, repeat }) => {
    const type = data.action.type;
    if (type === "GO_BACK" || type === "POP") {
      latest.current();
      return;
    }
    setReleased(true);
    repeat();
  });

  useFocusEffect(
    useCallback(() => {
      if (!enabled || released) return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        latest.current();
        return true;
      });
      return () => subscription.remove();
    }, [enabled, released]),
  );

  const release = useCallback(() => {
    setReleased(true);
    disablePrevention();
  }, [disablePrevention]);

  return { release };
}
