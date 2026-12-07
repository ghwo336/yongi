import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { s10 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 DealHold 보드: 이름 13 muted, 남은 날 26 / 700 / 줄 34 (문서는 24), 막대 높이 8 (문서는 6) 바탕 line, 사이 10 */
export const BAR_HEIGHT = 8;
export const styles = StyleSheet.create({
  block: { gap: s10 },
  label: { fontSize: fontSize.sub2, color: color.muted },
  left: { fontSize: fontSize.title1, lineHeight: lineHeight.titleMax, fontWeight: weight.bold, color: color.ink, ...tabularNums },
  track: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: color.line, overflow: "hidden" },
  fill: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2 },
});
