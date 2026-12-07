import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, size } from "../../tokens";
import { s12 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** md: 카드, 시트, 영수증 줄 (14). lg: 시트 안 줄 (이름 15, 값 16 600, 높이 52). 시안 Grant, Confirm 보드. */
/** 동작 글자(13, 줄 높이 18)의 터치 영역을 44 이상으로 넓힌다 */
export const ACTION_SLOP = { top: 13, bottom: 13, left: 12, right: 12 } as const;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", gap: s12 },
  rowLg: { alignItems: "center", minHeight: size.blockHeight },
  rowMd: { alignItems: "flex-start" },
  group: { flexShrink: 1, flexDirection: "row", justifyContent: "space-between", flexGrow: 1, gap: s12 },
  labelMd: { flexShrink: 0, fontSize: fontSize.sub, lineHeight: lineHeight.sub, color: color.muted },
  labelLg: { flexShrink: 0, fontSize: fontSize.body, color: color.muted },
  valueMd: { flexShrink: 1, textAlign: "right", fontSize: fontSize.sub, lineHeight: lineHeight.sub, color: color.ink, ...tabularNums },
  valueLg: { flexShrink: 1, textAlign: "right", fontSize: fontSize.block, fontWeight: weight.semibold, color: color.ink, ...tabularNums },
  strong: { fontWeight: weight.semibold },
  danger: { color: color.danger },
  actionBox: { flexDirection: "row", alignItems: "center", gap: s12 },
  action: { fontSize: fontSize.sub2, lineHeight: lineHeight.tight, color: color.muted },
});
