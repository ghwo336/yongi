import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s10, s12 } from "../../scale";

/** 시안 ConnectPartStates 보드 SiteRow: CheckRow와 같은 치수 (안쪽 9 / 12, 사이 10, 모서리 12, 글 13 / 18). 앞 칸 16 */
export const LEAD = 16;
/** 본 것 체크 원 (viewBox 16, 시안의 체크 선 1.8) */
export const CHECK_STROKE = 1.8;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s10, paddingVertical: 9, paddingHorizontal: s12, borderRadius: radius.checkRow },
  seen: { backgroundColor: color.surface },
  reading: { borderWidth: 1, borderStyle: "dashed", borderColor: color.dashed },
  lead: { width: LEAD, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  text: { flexShrink: 1, fontSize: fontSize.sub2, lineHeight: lineHeight.tight },
  textSeen: { color: color.ink },
  textReading: { color: color.muted },
});
