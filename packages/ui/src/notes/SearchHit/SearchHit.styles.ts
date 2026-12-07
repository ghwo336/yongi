import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s12 } from "../../scale";
import { weight } from "../../typography";

/** 시안 NotesSearch: 위아래 12, 사이 3, 가지 12 muted, 제목 15 / 600, 한 줄 13 / 19 muted, 찾은 말 ink 600. 줄 선 1 line (마지막은 없음). */
export const SNIPPET_LINE_HEIGHT = 19;
export const PRESSED_OPACITY = 0.6;

export const styles = StyleSheet.create({
  row: { paddingVertical: s12, gap: 3, borderBottomWidth: 1, borderBottomColor: color.line },
  last: { borderBottomWidth: 0 },
  branch: { fontSize: fontSize.small, color: color.muted },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  snippet: { fontSize: fontSize.sub2, lineHeight: SNIPPET_LINE_HEIGHT, color: color.muted },
  hit: { color: color.ink, fontWeight: weight.semibold },
});
