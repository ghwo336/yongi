import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";

/** 시안 Offline 보드: 검정 바탕, 모서리 14, 안쪽 10 x 14, 아이콘 18, 글 13 */
export const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.field,
    backgroundColor: color.ink,
  },
  text: { flexShrink: 1, fontSize: fontSize.sub2, color: color.bg },
});
