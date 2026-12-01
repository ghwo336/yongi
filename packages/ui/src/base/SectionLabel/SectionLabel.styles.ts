import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

export const styles = StyleSheet.create({
  muted: { fontSize: fontSize.sub2, color: color.muted },
  ink: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.ink },
});
