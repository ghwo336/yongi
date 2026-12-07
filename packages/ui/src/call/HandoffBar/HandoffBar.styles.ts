import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s8, s10, s14 } from "../../scale";

/** 시안 RefundCall 보드: 테두리 1 line, 모서리 16, 안쪽 8 / 8 / 8 / 14, 글 13 muted, 사이 10 */
export const styles = StyleSheet.create({
  bar: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: s10,
    paddingVertical: s8,
    paddingRight: s8,
    paddingLeft: s14,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.handoff,
  },
  label: { flexShrink: 1, fontSize: fontSize.sub2, color: color.muted },
});
