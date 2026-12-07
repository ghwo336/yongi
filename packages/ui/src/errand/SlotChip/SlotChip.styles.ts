import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { weight } from "../../typography";

/** 시안 ReserveDetail 보드: 높이 44, 옆 18, 모서리 14, 고르면 ink 바탕과 흰 글 15 / 600, 안 고르면 흰 바탕과 line 테두리 1, 글 15 / 500 */
export const styles = StyleSheet.create({
  chip: { height: size.touchMin, paddingHorizontal: 18, borderRadius: radius.field, alignItems: "center", justifyContent: "center" },
  chipSelected: { backgroundColor: color.ink },
  chipIdle: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.line },
  label: { fontSize: fontSize.body, fontWeight: weight.medium, color: color.ink },
  labelSelected: { fontWeight: weight.semibold, color: color.bg },
  labelDisabled: { color: color.chevron },
});
