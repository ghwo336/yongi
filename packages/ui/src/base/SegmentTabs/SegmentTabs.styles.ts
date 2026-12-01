import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { weight } from "../../typography";

/** 시안 Errands 보드: 탭 높이 44, 사이 18, 지금 탭은 600과 아래 2짜리 검정 줄, 아래 전체 줄은 line */
export const styles = StyleSheet.create({
  strip: { flexDirection: "row", gap: 18, borderBottomWidth: 1, borderBottomColor: color.line },
  tab: { minHeight: size.touchMin, paddingHorizontal: 2, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent", marginBottom: -1 },
  tabActive: { borderBottomColor: color.ink },
  label: { fontSize: fontSize.body, color: color.muted },
  labelActive: { fontWeight: weight.semibold, color: color.ink },
});
