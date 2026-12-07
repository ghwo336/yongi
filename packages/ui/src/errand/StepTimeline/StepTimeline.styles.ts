import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s6, s14, s18 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Detail 보드: 줄 사이 14, 점 칸 폭 12, 점 10 (위 여백 6), 이어 줄 1.5, 글 아래 여백 18, 이름 15, 시간 13 */
export const DOT = 10;
export const RAIL = 12;
export const LINE_WIDTH = 1.5;

export const styles = StyleSheet.create({
  list: {},
  item: { flexDirection: "row", gap: s14 },
  rail: { width: RAIL, alignItems: "center" },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, marginTop: s6 },
  dotDone: { backgroundColor: color.ink },
  dotTodo: { borderWidth: LINE_WIDTH, borderColor: color.chevron },
  line: { flexGrow: 1, width: LINE_WIDTH },
  lineDone: { backgroundColor: color.ink },
  lineLater: { backgroundColor: color.line },
  texts: { flexShrink: 1, gap: 1, paddingBottom: s18 },
  label: { fontSize: fontSize.body },
  labelDone: { color: color.ink, fontWeight: weight.regular },
  labelNow: { color: color.ink, fontWeight: weight.semibold },
  labelTodo: { color: color.muted, fontWeight: weight.regular },
  at: { fontSize: fontSize.sub2, color: color.muted },
});
