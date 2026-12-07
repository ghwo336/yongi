import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s8 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Verify 보드: 용이 24 + 글 13 / 600 회색, 사이 8, 알약 바탕 없음 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s8 },
  text: { flexShrink: 1, fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
});
