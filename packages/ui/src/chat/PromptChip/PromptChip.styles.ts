import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";

/** 시안 Home 보드: 회색 바탕, 모서리 18, 안쪽 10 / 14 / 10 / 10, 아이콘 상자와 글 사이 12, 글 15 */

export const styles = StyleSheet.create({
  chip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingRight: 14,
    paddingLeft: 10,
    borderRadius: radius.panel,
    backgroundColor: color.surface,
  },
  /** 누름은 전체 투명도 0.6 (시안 ComponentStates) */
  pressed: { opacity: 0.6 },
  text: { flexShrink: 1, fontSize: fontSize.body, color: color.ink },
});
