import { StyleSheet } from "react-native";
import { color, fontSize, opacity, radius } from "../../tokens";
import { s2, s12, s14 } from "../../scale";

/** 시안 MarketWithdrawStates 6번 타일, DevAnswers1210 못 만났어 시트: 높이 64 이상, 옆 14, 사이 12, 테두리 1 line, 모서리 14 */
export const ACTION_ROW_MIN_HEIGHT = 64;

export const styles = StyleSheet.create({
  row: { minHeight: ACTION_ROW_MIN_HEIGHT, flexDirection: "row", alignItems: "center", gap: s12, paddingHorizontal: s14, borderWidth: 1, borderColor: color.line, borderRadius: radius.field },
  /** 꺼짐: 투명도 0.4, 누름 없음 */
  disabled: { opacity: opacity.switchOff },
  /** 제목과 설명 사이 2 */
  texts: { flexGrow: 1, flexShrink: 1, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: "600", color: color.ink },
  /** 설명 12/17 muted, 낱말 줄바꿈 */
  sub: { fontSize: fontSize.small, lineHeight: 17, color: color.muted },
});
