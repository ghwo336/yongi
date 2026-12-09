import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s12 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 Errands 보드: 위아래 12, 상자와 글 사이 12, 이름 15 / 600, 설명 13, 금액 15 / 600 (못 감은 취소선, 회색), 상태 12 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s12, paddingVertical: s12 },
  texts: { flexGrow: 1, flexShrink: 1, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { fontSize: fontSize.sub2, color: color.muted },
  right: { alignItems: "flex-end", gap: s2 },
  amount: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink, ...tabularNums },
  /** DR-72 환불됨: 12 / 600 good, goodTint 바탕, 모서리 8, 안쪽 1 / 7 */
  amountTag: { fontSize: fontSize.small, fontWeight: weight.semibold, color: color.good, backgroundColor: color.goodTint, borderRadius: 8, overflow: "hidden", paddingVertical: 1, paddingHorizontal: 7 },
  amountStruck: { color: color.muted, textDecorationLine: "line-through" },
});
