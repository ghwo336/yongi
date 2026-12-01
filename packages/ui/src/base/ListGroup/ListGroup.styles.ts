import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";

export const styles = StyleSheet.create({
  group: { backgroundColor: color.surface, borderRadius: radius.card, paddingHorizontal: 16 },
  separator: { height: 1, backgroundColor: color.line },
});
