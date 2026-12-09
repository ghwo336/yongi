import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useContext } from "react";
import { Pressable, StyleSheet } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import { color } from "../tokens";
import { RowCornersContext } from "./rowCorners";
import { rowOverlayOpacity, rowPressStyle, usePressProgress } from "./press";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableRowProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  /** 하네스 전용: 눌린 모양으로 시작한다 (스토리에서 덮개를 붙들어 둔다). 앱 화면은 쓰지 않는다 */
  held?: boolean;
};

/**
 * 목록 줄의 누름 (DR-91, DR-92): 줄 전체에 ink 6% 덮개 (color.pressOverlay), 크기 그대로.
 * 누르면 바로 켜지고 떼면 150ms로 꺼진다. 동작 줄이기면 덮개 대신 투명도 0.6. disabled면 누름 반응이 없다.
 * 덮개는 눌린 줄의 모양 안에만 그린다: 자기 style에 borderRadius가 있으면 그 값(테두리 안쪽),
 * 없고 ListGroup 안이면 묶음이 정한 위아래 모서리 (RowCornersContext), 둘 다 없으면 네모.
 */
export function PressableRow({ style, children, onPressIn, onPressOut, disabled, held, ...rest }: PressableRowProps) {
  const { progress, reduced, pressIn, pressOut } = usePressProgress(true, held);
  const group = useContext(RowCornersContext);
  const flat = StyleSheet.flatten(style) ?? {};
  const ownRadius = typeof flat.borderRadius === "number" && flat.borderRadius > 0 ? flat.borderRadius : undefined;
  const widthOf = typeof flat.borderWidth === "number" ? flat.borderWidth : 0;
  const grouped = ownRadius === undefined && group !== undefined;
  const top = ownRadius !== undefined ? Math.max(0, ownRadius - widthOf) : grouped ? group.top : 0;
  const bottom = ownRadius !== undefined ? Math.max(0, ownRadius - widthOf) : grouped ? group.bottom : 0;
  const insetStyle = grouped && group.inset > 0 ? { marginHorizontal: -group.inset, paddingHorizontal: group.inset } : null;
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
      style={[style, insetStyle, rowStyle]}
    >
      {children}
      {reduced ? null : (
        <Animated.View
          testID="press-overlay"
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: color.pressOverlay, borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom }, overlayStyle]}
        />
      )}
    </AnimatedPressable>
  );
}
