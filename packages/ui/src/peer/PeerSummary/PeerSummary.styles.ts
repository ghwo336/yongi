import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s6, s10, s12, s14 } from "../../scale";

/** 시안 PeerThread, PeerStates 보드: 바탕 surface, 모서리 20, 안쪽 14, 사진 56 (모서리 12), 줄 판 흰 바탕 모서리 14 */
export const PHOTO = 56;
export const LOCK_ICON = 13;

export const styles = StyleSheet.create({
  card: { backgroundColor: color.surface, borderRadius: 20, padding: s14, gap: s10 },
  head: { flexDirection: "row", alignItems: "center", gap: s12 },
  photo: { width: PHOTO, height: PHOTO, borderRadius: 12, backgroundColor: color.line },
  titles: { flexShrink: 1, gap: 4 },
  title: { fontSize: fontSize.block, fontWeight: "600", color: color.ink },
  tagRow: { flexDirection: "row" },
  tag: { backgroundColor: color.bg, borderRadius: 8, paddingVertical: s2, paddingHorizontal: 7 },
  tagText: { fontSize: 11, fontWeight: "600", color: color.muted },
  lines: { backgroundColor: color.bg, borderRadius: 14, paddingVertical: s10, paddingHorizontal: s12, gap: s6 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: s12 },
  label: { fontSize: fontSize.sub2, lineHeight: 19, color: color.muted },
  value: { flexShrink: 1, fontSize: fontSize.sub2, lineHeight: 19, fontWeight: "600", color: color.ink, textAlign: "right" },
  note: { flexDirection: "row", alignItems: "center", gap: 5 },
  noteText: { flexShrink: 1, fontSize: fontSize.small, color: color.muted },
});
