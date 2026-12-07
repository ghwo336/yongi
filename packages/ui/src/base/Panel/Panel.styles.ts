import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";
import { s12, s14, s16 } from "../../scale";

/** 회색 판은 모서리 panel(18), 흰 판은 cardInner(15). 안쪽 여백은 시안 값 (Cancel, Confirm 보드) */
/** lg: 시안 Perms 보드의 서비스 카드 안쪽 여백 (위 14, 옆 14, 아래 16) */
export const LG_PADDING = { paddingTop: s14, paddingHorizontal: s14, paddingBottom: s16 } as const;

export const styles = StyleSheet.create({
  surface: { backgroundColor: color.surface, borderRadius: radius.panel, paddingVertical: s14, paddingHorizontal: s16 },
  white: { backgroundColor: color.bg, borderRadius: radius.cardInner, paddingVertical: s12, paddingHorizontal: s14 },
});
