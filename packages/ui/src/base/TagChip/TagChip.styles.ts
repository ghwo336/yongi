import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

export const styles = StyleSheet.create({
  chip: {
    alignSelf: "flex-start",
    height: 26,
    paddingHorizontal: 10,
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: color.surface,
  },
  label: { fontSize: fontSize.small, lineHeight: 18, fontWeight: weight.semibold, color: color.ink },
});
