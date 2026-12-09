import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { Pressable, StyleSheet } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import { color } from "../tokens";
import { rowOverlayOpacity, rowPressStyle, usePressProgress } from "./press";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableRowProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

/**
 * 목록 줄의 누름 (DR-91): 줄 전체에 ink 6% 덮개 (color.pressOverlay), 크기 그대로.
 * 누르면 바로 켜지고 떼면 150ms로 꺼진다. 동작 줄이기면 덮개 대신 투명도 0.6. disabled면 누름 반응이 없다.
 */
export function PressableRow({ style, children, onPressIn, onPressOut, disabled, ...rest }: PressableRowProps) {
  const { progress, reduced, pressIn, pressOut } = usePressProgress(true);
  // 덮개는 줄 자신의 모서리를 따른다 (테두리 안쪽에 깔리므로 테두리 두께만큼 뺀다)
  const flat = StyleSheet.flatten(style) ?? {};
  const radiusOf = typeof flat.borderRadius === "number" ? flat.borderRadius : 0;
  const widthOf = typeof flat.borderWidth === "number" ? flat.borderWidth : 0;
  const overlayRadius = Math.max(0, radiusOf - widthOf);
  const rowStyle = useAnimatedStyle(() => rowPressStyle(progress.value, reduced));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: rowOverlayOpacity(progress.value) }));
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
      style={[style, rowStyle]}
    >
      {children}
      {reduced ? null : (
        <Animated.View
          testID="press-overlay"
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: color.pressOverlay, borderRadius: overlayRadius }, overlayStyle]}
        />
      )}
    </AnimatedPressable>
  );
}
