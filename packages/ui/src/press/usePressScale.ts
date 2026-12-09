import { useAnimatedStyle } from "react-native-reanimated";
import { scalePressStyle, usePressProgress } from "./press";

/**
 * 누르는 동안 크기 0.97 (동작 줄이기면 투명도 0.6)를 어느 뷰에든 건다.
 * 누르는 곳(Pressable)과 크기가 변하는 곳(카드 전체)이 다를 때 쓴다 (LiveCard). 반환한 style은 Animated 뷰에 준다.
 */
export function usePressScale() {
  const { progress, reduced, pressIn, pressOut } = usePressProgress(false);
  const style = useAnimatedStyle(() => scalePressStyle(progress.value, reduced));
  return { style, onPressIn: pressIn, onPressOut: pressOut };
}
