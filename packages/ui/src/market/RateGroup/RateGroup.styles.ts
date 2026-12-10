import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { weight } from "../../typography";
import { s2, s10, s14, s16 } from "../../scale";

/**
 * DevAnswers1210 "거래 상세 별점": 회색 바탕 모서리 20, 안쪽 14 16, 사이 10. 물음 14/600, 별 26 사이 14, 아래 12 muted.
 * 매긴 뒤는 한 줄 묶음: 회색 바탕 모서리 20, 안쪽 가로 16, 높이 52 이상, "내 별점" 15 + 오른쪽 별 16 (사이 2).
 */
export const DONE_STAR = 16;
export const DONE_STROKE = 1.8;
export const DONE_MIN_HEIGHT = 52;
export const STAR_PATH = "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z";

export const styles = StyleSheet.create({
  group: { backgroundColor: color.surface, borderRadius: radius.card, paddingVertical: s14, paddingHorizontal: s16, gap: s10, alignItems: "flex-start" },
  question: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink },
  hint: { fontSize: fontSize.small, lineHeight: lineHeight.tight, color: color.muted },
  done: { flexDirection: "row", alignItems: "center", gap: s10, minHeight: DONE_MIN_HEIGHT, paddingHorizontal: s16, backgroundColor: color.surface, borderRadius: radius.card },
  doneLabel: { flexGrow: 1, fontSize: fontSize.body, color: color.ink },
  doneStars: { flexDirection: "row", gap: s2 },
});
