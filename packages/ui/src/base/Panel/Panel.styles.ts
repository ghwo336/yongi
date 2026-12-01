import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";

/** 회색 판은 모서리 panel(18), 흰 판은 cardInner(15). 안쪽 여백은 시안 값 (Cancel, Confirm 보드) */
export const styles = StyleSheet.create({
  surface: { backgroundColor: color.surface, borderRadius: radius.panel, paddingVertical: 14, paddingHorizontal: 16 },
  white: { backgroundColor: color.bg, borderRadius: radius.cardInner, paddingVertical: 12, paddingHorizontal: 14 },
});
