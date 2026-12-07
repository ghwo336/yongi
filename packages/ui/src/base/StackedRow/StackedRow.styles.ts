import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { s4, s14 } from "../../scale";
import { weight } from "../../typography";

export const styles = StyleSheet.create({
  row: { paddingVertical: s14, gap: s4 },
  label: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  value: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
  note: { color: color.muted },
  valueMuted: { color: color.muted },
});
