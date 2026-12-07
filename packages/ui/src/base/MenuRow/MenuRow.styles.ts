import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { s12 } from "../../scale";

export const styles = StyleSheet.create({
  row: { minHeight: size.menuRow, flexDirection: "row", alignItems: "center", gap: s12 },
  label: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, color: color.ink },
  labelDanger: { color: color.danger },
  value: { fontSize: fontSize.sub, color: color.muted },
});
