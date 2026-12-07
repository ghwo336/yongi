import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s12, s14 } from "../../scale";

/** 시안 DisputeSheet 보드: 높이 48, 모서리 14, 테두리 1.5, 왼쪽 원 20 (테두리 2), 고르면 안쪽 점 10 */
export const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: s12,
    paddingHorizontal: s14,
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: color.line,
  },
  rowSelected: { borderColor: color.ink },
  circle: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: color.switchOff, alignItems: "center", justifyContent: "center" },
  circleSelected: { borderColor: color.ink },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.ink },
  label: { fontSize: fontSize.body, color: color.ink },
});
