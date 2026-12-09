import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s4, s6, s12, s14 } from "../../scale";

/** 시안 PeerList, PeerStates 보드: 짝 얼굴 44 + 내 용이 20 (흰 테두리 2), 줄 위아래 14, 사이 12, 아래 선 1 line */
export const FACE = 48;
export const THEIRS = 44;
export const THEIRS_ART = 36;
export const MINE = 20;
export const MINE_RING = 2;
export const STATUS_DOT = 6;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: s12, paddingVertical: s14, borderBottomWidth: 1, borderBottomColor: color.line },
  rowLast: { borderBottomWidth: 0 },
  /** 누름 덮개 (ink 6%): 줄 전체. 켤 때 바로, 끌 때 150ms (DR-91 7절) */
  overlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: color.pressOverlay },
  face: { width: FACE, height: FACE },
  theirs: { width: THEIRS, height: THEIRS, borderRadius: THEIRS / 2, alignItems: "center", justifyContent: "center" },
  mineWrap: { position: "absolute", right: -2, bottom: -2, borderRadius: (MINE + MINE_RING * 2) / 2, borderWidth: MINE_RING, borderColor: color.bg },
  body: { flex: 1, minWidth: 0, gap: 3 },
  head: { flexDirection: "row", alignItems: "center", gap: s6 },
  name: { fontSize: fontSize.body, fontWeight: "600", color: color.ink },
  kind: { backgroundColor: color.surface, borderRadius: 8, paddingVertical: s2, paddingHorizontal: 7 },
  kindText: { fontSize: 11, fontWeight: "600", color: color.muted },
  time: { marginLeft: "auto", fontSize: fontSize.small, color: color.muted },
  title: { fontSize: fontSize.sub2, color: color.muted },
  last: { fontSize: fontSize.sub, lineHeight: 20, color: color.ink },
  status: { flexDirection: "row", marginTop: 2 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: s4 },
  statusTalking: { fontSize: fontSize.small, fontWeight: "600", color: color.muted },
  statusNeeds: { borderRadius: 8, paddingVertical: s2, paddingHorizontal: 8 },
  statusNeedsText: { fontSize: fontSize.small, fontWeight: "600" },
  statusDeal: { fontSize: fontSize.small, fontWeight: "600", color: color.good },
  statusOff: { fontSize: fontSize.small, fontWeight: "600", color: color.muted },
});
