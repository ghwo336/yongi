import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { s10 } from "../../scale";
import { weight } from "../../typography";

export const styles = StyleSheet.create({
  chip: {
    alignSelf: "flex-start",
    height: 26,
    paddingHorizontal: s10,
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: color.surface,
  },
  label: { fontSize: fontSize.small, lineHeight: lineHeight.tight, fontWeight: weight.semibold, color: color.ink },
});
