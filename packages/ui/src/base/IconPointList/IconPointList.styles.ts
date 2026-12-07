import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s6, s10, s12, s14, s16, s18, s20 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 Verify(아이콘, 판, 줄 사이 선), Notify(점, 판), Wake와 Waking(판 없음, 단계 표시) 보드.
 * 표시 칸은 판 없이 쓸 때 16 x 16 (점 6, 체크 14, 기다림 점 4 x 3)이다.
 */
export const MARKER_BOX = 16;
export const DOT = 6;
export const ICON_SIZE = 20;
export const CHECK_SIZE = 14;

export const styles = StyleSheet.create({
  list: { alignSelf: "center", gap: s14 },
  panel: { alignSelf: "stretch", backgroundColor: color.surface, borderRadius: radius.card },
  panelDivided: { paddingVertical: s6, paddingHorizontal: s16 },
  panelPlain: { paddingVertical: s18, paddingHorizontal: s20, gap: s12 },
  row: { flexDirection: "row", gap: s12 },
  rowDivided: { paddingVertical: s12 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: color.line },
  rowCenter: { alignItems: "center", gap: s10 },
  rowTop: { alignItems: "flex-start" },
  marker: { width: MARKER_BOX, height: MARKER_BOX, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  textIcon: { flexShrink: 1, fontSize: fontSize.sub, lineHeight: lineHeight.sub2, color: color.ink },
  textDot: { flexShrink: 1, fontSize: fontSize.body, color: color.ink },
  textNow: { fontWeight: weight.semibold },
  textTodo: { color: color.muted },
});
