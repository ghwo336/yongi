import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4, s6 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Perms 보드: 위 6, 옆 4, 글 13 muted, "다시 받기" 13 / 600 검정 높이 32 */
export const LINK_HEIGHT = 32;
export const LINK_SLOP = 6;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: s6, paddingHorizontal: s4 },
  text: { flexShrink: 1, fontSize: fontSize.sub2, color: color.muted },
  link: { minHeight: LINK_HEIGHT, justifyContent: "center" },
  linkText: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.ink },
});
