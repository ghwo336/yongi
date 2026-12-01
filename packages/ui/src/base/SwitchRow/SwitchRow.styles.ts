import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  texts: { flexGrow: 1, flexShrink: 1, gap: 1 },
  title: { fontSize: fontSize.body, color: color.ink },
  desc: { fontSize: fontSize.small, color: color.muted },
});
