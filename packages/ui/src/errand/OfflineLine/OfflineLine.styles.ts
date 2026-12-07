import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 11, paddingHorizontal: 14, borderRadius: radius.cardInner, backgroundColor: color.surface },
  text: { flexShrink: 1, fontSize: fontSize.sub2, color: color.muted },
});
