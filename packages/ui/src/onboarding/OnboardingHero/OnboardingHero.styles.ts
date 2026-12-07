import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { s10 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Start 보드: 용이 셋 아래 맞춤(가운데 용이 양옆 -6 겹침), 사이 28, 제목 28 / 38 / 700 자간 -0.5, 설명 15 / 23 회색 */
export const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: 28 },
  yongis: { flexDirection: "row", alignItems: "flex-end" },
  center: { marginHorizontal: -6 },
  texts: { alignItems: "center", gap: s10 },
  title: { textAlign: "center", fontSize: fontSize.display28, lineHeight: lineHeight.display30, fontWeight: weight.bold, letterSpacing: -0.5, color: color.ink },
  desc: { textAlign: "center", fontSize: fontSize.body, lineHeight: lineHeight.relaxed, color: color.muted },
});
