import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { weight } from "../../typography";

export const styles = StyleSheet.create({
  row: { paddingVertical: 14, gap: 4 },
  label: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  value: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
  valueMuted: { color: color.muted },
});
