import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { weight } from "../../typography";

/** 시안 Errands, Perms 보드: 26 / 700 / 줄 높이 34, 자간 -0.4, 오른쪽 자리와 아래 맞춤 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  title: { flexShrink: 1, fontSize: fontSize.title1, lineHeight: lineHeight.titleMax, fontWeight: weight.bold, letterSpacing: -0.4, color: color.ink },
});
