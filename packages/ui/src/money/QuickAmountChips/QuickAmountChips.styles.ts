import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { s8 } from "../../scale";
import { weight } from "../../typography";

/** 시안 GrantEdit 보드: 알약 높이 44, 모서리 22, 테두리 1, 사이 8, 글 14 / 600, 반씩 나눈다 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: s8 },
  chip: {
    flex: 1,
    height: size.pillHeight,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink },
});
