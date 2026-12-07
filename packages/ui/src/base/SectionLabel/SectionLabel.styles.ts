import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

export const styles = StyleSheet.create({
  /** 시안 Verify, Pick, Services 등: 13 / 600 / muted */
  muted: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  ink: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.ink },
});
