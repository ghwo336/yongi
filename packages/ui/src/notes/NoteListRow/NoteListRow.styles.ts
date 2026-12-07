import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s8, s12 } from "../../scale";
import { weight } from "../../typography";

export const NOTE_ROW_MIN_HEIGHT = 60;
export const NOTE_ROW_ICON = 20;
export const NOTE_ROW_CHEVRON = 16;
export const PRESSED_OPACITY = 0.6;

/**
 * 시안 NotesHome, NoteDoc: 최소 높이 60, 안쪽 위아래 8, 사이 12, 아이콘 20, 제목 15 / 600, 아래 13 muted 한 줄(말줄임),
 * 값 14 muted, 꺾쇠 16, 줄 선 1 line (마지막 줄은 없음).
 */
export const styles = StyleSheet.create({
  row: { minHeight: NOTE_ROW_MIN_HEIGHT, paddingVertical: s8, flexDirection: "row", alignItems: "center", gap: s12, borderBottomWidth: 1, borderBottomColor: color.line },
  last: { borderBottomWidth: 0 },
  texts: { flexGrow: 1, flexShrink: 1, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { fontSize: fontSize.sub2, color: color.muted },
  value: { fontSize: fontSize.sub, color: color.muted },
});
