import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { weight } from "../../typography";

/**
 * 시안 보드: title1 26 / 34 / 자간 -0.4 (Errands, Perms), title2 24 / 32 / 자간 -0.3 (Verify, Pick), title3 22 / 30 (Wake, Notify, VerifyWait).
 * 설명은 15 / 23 회색 (Pick은 22). 제목과 설명 사이 10.
 */
export const DESC_LINE_HEIGHT = 23;

export const styles = StyleSheet.create({
  column: { alignSelf: "stretch" },
  center: { alignItems: "center" },
  title: { fontWeight: weight.bold, color: color.ink },
  title1: { fontSize: fontSize.title1, lineHeight: lineHeight.titleMax, letterSpacing: -0.4 },
  title2: { fontSize: fontSize.title2, lineHeight: lineHeight.titleMin, letterSpacing: -0.3 },
  title3: { fontSize: fontSize.title3, lineHeight: 30 },
  desc: { fontSize: fontSize.body, color: color.muted },
  textCenter: { textAlign: "center" },
});
