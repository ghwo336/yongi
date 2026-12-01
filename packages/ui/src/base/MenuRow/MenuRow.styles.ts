import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";

export const styles = StyleSheet.create({
  row: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 12 },
  label: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, color: color.ink },
  labelDanger: { color: color.danger },
  value: { fontSize: fontSize.sub, color: color.muted },
});
