import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";

/** 시안 Main, OrderLive 보드: 안쪽 9 / 12, 사이 10, 글 13 / 18, 모서리 12. 앞 칸 16 */
export const LEAD = 16;
/** 통과 원 (viewBox 16, 시안의 체크 선 1.8) */
export const PASS_CHECK_STROKE = 1.8;
/** 아직 빈 원: 지름 10, 테두리 1.5 */
export const TODO_RING = 10;
export const TODO_RING_BORDER = 1.5;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderRadius: radius.checkRow },
  pass: { backgroundColor: color.surface },
  wait: { borderWidth: 1, borderStyle: "dashed", borderColor: color.dashed },
  lead: { width: LEAD, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  ring: { width: TODO_RING, height: TODO_RING, borderRadius: TODO_RING / 2, borderWidth: TODO_RING_BORDER, borderColor: color.chevron },
  text: { flexShrink: 1, fontSize: fontSize.sub2, lineHeight: 18 },
  textOn: { color: color.ink },
  textOff: { color: color.muted },
});
