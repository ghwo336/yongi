import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s2, s4, s6, s8, s12 } from "../../scale";
import { tabularNums, weight } from "../../typography";

export const THUMB = 44;
export const STATUS_DOT = 6;

/**
 * 시안 Errands 보드, ErrandsMarket 보드 (DR-110): 위아래 12, 상자와 글 사이 12, 종류 꼬리표와 이름 사이 6, 이름 15 / 600 한 줄, 설명 13 / 18 한 줄,
 * 금액 15 / 600 (못 감은 취소선, 회색), 오른쪽 금액과 꼬리표 사이 4, 상태 12. 중고 꼬리표: 점 6 + 12/600 muted, 내 확인 필요 12/600 꽃색 + 연한 바탕 모서리 8 안 2/8.
 * 매물 사진 44 모서리 12 (불러오는 동안 photoWait).
 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s12, paddingVertical: s12 },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.iconBox, overflow: "hidden", backgroundColor: color.photoWait, flexShrink: 0 },
  thumbImage: { width: THUMB, height: THUMB },
  texts: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 3 },
  head: { flexDirection: "row", alignItems: "center", gap: s6, minWidth: 0 },
  title: { flexShrink: 1, fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { fontSize: fontSize.sub2, lineHeight: lineHeight.tight, color: color.muted },
  right: { flexShrink: 0, alignItems: "flex-end", gap: s4 },
  amount: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink, ...tabularNums },
  /** DR-72 환불됨: 12 / 600 good, goodTint 바탕, 모서리 8, 안쪽 1 / 7 */
  amountTag: { fontSize: fontSize.small, fontWeight: weight.semibold, color: color.good, backgroundColor: color.goodTint, borderRadius: 8, overflow: "hidden", paddingVertical: 1, paddingHorizontal: 7 },
  amountStruck: { color: color.muted, textDecorationLine: "line-through" },
  pill: { borderRadius: 8, paddingVertical: s2, paddingHorizontal: s8 },
  pillText: { fontSize: fontSize.small, fontWeight: weight.semibold },
  dotRow: { flexDirection: "row", alignItems: "center", gap: s4 },
  dotText: { fontSize: fontSize.small, fontWeight: weight.semibold, color: color.muted },
});
