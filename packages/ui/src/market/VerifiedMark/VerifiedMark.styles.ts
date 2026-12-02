import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

/** 시안 MyMarket 보드: 오른쪽 정렬, 사이 4, 글 12 / 600 muted */
export const styles = StyleSheet.create({
  row: { alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 4 },
  label: { fontSize: fontSize.small, fontWeight: weight.semibold, color: color.muted },
});
