import Animated from "react-native-reanimated";
import { Pressable } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import { usePressScale } from "./usePressScale";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> };

/**
 * 버튼과 눌리는 카드의 누름 (DR-91): 누르는 동안 크기 0.97 (누를 때 100ms, 뗄 때 150ms, ease-out).
 * 동작 줄이기면 크기 변화 없이 투명도 0.6. disabled면 누름 반응이 없다 (진행 중도 쓰는 쪽이 disabled로 넘긴다).
 */
export function PressableScale({ style, onPressIn, onPressOut, disabled, ...rest }: PressableScaleProps) {
  const { style: animated, onPressIn: pressIn, onPressOut: pressOut } = usePressScale();
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled) pressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        pressOut();
        onPressOut?.(event);
      }}
      style={[style, animated]}
    />
  );
}
