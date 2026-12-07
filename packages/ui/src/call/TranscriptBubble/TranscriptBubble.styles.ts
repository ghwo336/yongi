import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s8, s12 } from "../../scale";

/** 시안 Call 보드: 모서리 14, 안쪽 8 / 12, 글 13 / 19, 최대 230. 용이는 오른쪽 연한 꽃색, 상대는 왼쪽 회색 */
export const MAX_WIDTH = 230;
export const BUBBLE_RADIUS = 14;

export const styles = StyleSheet.create({
  bubble: { maxWidth: MAX_WIDTH, paddingVertical: s8, paddingHorizontal: s12, borderRadius: BUBBLE_RADIUS },
  yongi: { alignSelf: "flex-end" },
  other: { alignSelf: "flex-start", backgroundColor: color.surface },
  text: { fontSize: fontSize.sub2, lineHeight: 19, color: color.ink },
});
