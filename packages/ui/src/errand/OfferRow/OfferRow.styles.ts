import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s2, s12 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 OverLimit, Calendar 보드: 상자와 글 사이 12, 이름 15 / 600, 금액 15 / 600, 출처 12.
 *  부가 설명은 출처가 있으면 13 (Calendar), 없으면 12 (OverLimit, DealSeller). */
export const PHOTO = 44;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: s12 },
  rowCenter: { alignItems: "center" },
  photo: { width: PHOTO, height: PHOTO, borderRadius: radius.iconBox, backgroundColor: color.surface },
  texts: { flexGrow: 1, flexShrink: 1, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { color: color.muted },
  subWithPrice: { fontSize: fontSize.small },
  subWithNote: { fontSize: fontSize.sub2 },
  note: { fontSize: fontSize.small, color: color.muted },
  price: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink, ...tabularNums },
});
