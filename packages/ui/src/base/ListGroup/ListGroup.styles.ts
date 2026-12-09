import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";
import { s16 } from "../../scale";

export const styles = StyleSheet.create({
  group: { backgroundColor: color.surface, borderRadius: radius.card, paddingHorizontal: s16, overflow: "hidden" },
  separator: { height: 1, backgroundColor: color.line },
});
