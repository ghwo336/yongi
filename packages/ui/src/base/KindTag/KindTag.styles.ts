import { StyleSheet } from "react-native";
import { color } from "../../tokens";
import { weight } from "../../typography";

/** 시안 ErrandsMarket 보드: 11/16 600 muted, 선 1 line, 모서리 6, 옆 5, 바탕 없음 (진행 카드 안은 흰 바탕) */
export const styles = StyleSheet.create({
  tag: { flexShrink: 0, borderWidth: 1, borderColor: color.line, borderRadius: 6, paddingHorizontal: 5 },
  onSurface: { backgroundColor: color.bg },
  label: { fontSize: 11, lineHeight: 16, fontWeight: weight.semibold, color: color.muted },
});
