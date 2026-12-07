import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s8, s12 } from "../../scale";
import { weight } from "../../typography";

export const SOURCE_BOX = 36;
export const SOURCE_BOX_RADIUS = 10;
export const SOURCE_GLOBE = 18;
export const SOURCE_EXTERNAL = 18;
export const SOURCE_MIN_HEIGHT = 60;
export const PRESSED_OPACITY = 0.6;

/**
 * 시안 WebSources: NoteListRow 모양(최소 높이 60, 안쪽 위아래 8, 사이 12, 제목 15 / 600, 아래 13 muted 한 줄)
 * + 흰 아이콘 상자 36 (모서리 10, 지구 18), 오른쪽 바깥 링크 18 muted.
 */
export const styles = StyleSheet.create({
  row: { minHeight: SOURCE_MIN_HEIGHT, paddingVertical: s8, flexDirection: "row", alignItems: "center", gap: s12, borderBottomWidth: 1, borderBottomColor: color.line },
  last: { borderBottomWidth: 0 },
  box: { width: SOURCE_BOX, height: SOURCE_BOX, borderRadius: SOURCE_BOX_RADIUS, backgroundColor: color.bg, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  texts: { flexGrow: 1, flexShrink: 1, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { fontSize: fontSize.sub2, color: color.muted },
});
