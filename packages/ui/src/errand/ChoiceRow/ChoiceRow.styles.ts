import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { weight } from "../../typography";

/** 시안 TrainDetail 보드: 모서리 14, 안쪽 12 / 14, 사이 12, 고르면 ink 바탕과 흰 글(테두리 없음), 안 고르면 흰 바탕과 line 테두리 1. 원 18 (테두리 2), 안쪽 점 8. 이름 15 / 600, 값 15 / 700, 아래 글 12 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.field, paddingVertical: 12, paddingHorizontal: 14 },
  rowSelected: { backgroundColor: color.ink },
  rowIdle: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.line },
  circle: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: color.switchOff, alignItems: "center", justifyContent: "center" },
  circleSelected: { borderColor: color.bg },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.bg },
  label: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  right: { alignItems: "flex-end" },
  price: { fontSize: fontSize.body, fontWeight: weight.bold, color: color.ink },
  note: { fontSize: fontSize.small, color: color.muted },
  onInk: { color: color.bg },
  circleOff: { borderColor: color.chevron },
  soldOutText: { color: color.chevron },
  mutedText: { color: color.muted },
});
