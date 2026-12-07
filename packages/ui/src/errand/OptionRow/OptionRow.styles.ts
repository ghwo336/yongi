import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s12 } from "../../scale";
import { weight } from "../../typography";

/** 시안 ReserveOptions, TrainPick 보드: 사이 12, 최소 높이 64 (children만 있으면 56), 제목 15 / 600, 부가 12 muted, 굵은 줄 13 / 600 */
/** 눌렀을 때 투명도 0.6 (reserve-options.md UX) */
export const PRESSED_OPACITY = 0.6;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s12, minHeight: 64 },
  rowChildrenOnly: { minHeight: 56 },
  texts: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { fontSize: fontSize.small, color: color.muted },
  strong: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.ink },
  children: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
});
