import { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { motion, opacity } from "../../tokens";

/**
 * 누르는 동안 크기 0.97 (누를 때 100ms, 뗄 때 150ms, ease-out). 동작 줄이기면 크기 대신 투명도 0.6. 비활성과 진행 중은 반응 없음 (DR-91 7절).
 * 메뉴바 칸용. 다른 버튼과 줄의 누름은 다른 레인이 맡는다 (나중에 리드가 하나로 합친다).
 */
export function usePressScale(disabled?: boolean) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  const style = useAnimatedStyle(() =>
    reduced ? { opacity: 1 - pressed.value * (1 - opacity.pressed) } : { transform: [{ scale: 1 - pressed.value * (1 - motion.press.scale) }] },
  );
  const to = (value: 0 | 1, duration: number) => {
    if (disabled) return;
    pressed.value = withTiming(value, { duration, easing: Easing.out(Easing.ease) });
  };
  return { style, onPressIn: () => to(1, motion.press.inMs), onPressOut: () => to(0, motion.press.outMs) };
}
