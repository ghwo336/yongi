import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s8, s10, s12, s14, s16 } from "../../scale";

/** 시안 PeerThread, PeerThreadAgreed 보드: 위 선 1 line, 안쪽 10 16, 알약 48 (모서리 24), 알림 판 모서리 16, 검정 알약 40 */
export const TALK_ICON = 18;

export const styles = StyleSheet.create({
  bar: { backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.line, paddingTop: s10, paddingHorizontal: s16, gap: s8 },
  talk: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: color.line, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: s8 },
  talkText: { fontSize: fontSize.body, fontWeight: "600", color: color.ink },
  needs: { borderRadius: 16, paddingVertical: s12, paddingHorizontal: s14, flexDirection: "row", alignItems: "center", gap: s10 },
  needsTexts: { flex: 1 },
  needsTitle: { fontSize: fontSize.sub, lineHeight: 20, fontWeight: "600", color: color.ink },
  needsBody: { fontSize: fontSize.sub2, lineHeight: 20, color: color.muted },
  action: { height: 40, paddingHorizontal: s16, borderRadius: 20, backgroundColor: color.ink, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: fontSize.sub, fontWeight: "600", color: color.bg },
});
