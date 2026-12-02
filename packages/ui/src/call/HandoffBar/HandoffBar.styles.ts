import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";

/** 시안 RefundCall 보드: 테두리 1 line, 모서리 16, 안쪽 8 / 8 / 8 / 14, 글 13 muted, 사이 10 */
export const styles = StyleSheet.create({
  bar: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 8,
    paddingRight: 8,
    paddingLeft: 14,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.handoff,
  },
  label: { flexShrink: 1, fontSize: fontSize.sub2, color: color.muted },
});
