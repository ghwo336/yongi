import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";

/** 시안 AlertsOff: 바탕 surface, 모서리 20, 안쪽 12 / 12 / 12 / 16, 가로 가운데 맞춤, 사이 12, 글 15 / 22 */
export const NOTICE_RADIUS = 20;

export const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 16,
    borderRadius: NOTICE_RADIUS,
    backgroundColor: color.surface,
  },
  text: { flex: 1, fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
});
