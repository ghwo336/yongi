import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

/** 시안 Login 보드: 가운데 맞춤, 사이 24, 제목 22 / 30 / 700, 설명 15 / 23 회색 */
export const styles = StyleSheet.create({
  column: { alignItems: "center", gap: 24 },
  title: { textAlign: "center", fontSize: fontSize.title3, lineHeight: 30, fontWeight: weight.bold, color: color.ink },
  desc: { textAlign: "center", fontSize: fontSize.body, lineHeight: 23, color: color.muted },
});
