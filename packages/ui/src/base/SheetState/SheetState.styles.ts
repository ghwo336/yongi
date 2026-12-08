import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { weight } from "../../typography";

/** 시안 MoreStates 보드 "시트 안": 가운데 모음, 불러오는 중은 점과 글 사이 10, 실패는 아이콘, 글, 다시 시도 사이 8. 글 14 muted, 다시 시도 14 / 600 ink, 밑줄 없음 (DR-82). 높이는 시트가 정하는 대로 최소 96 */
export const styles = StyleSheet.create({
  loading: { minHeight: 96, alignItems: "center", justifyContent: "center", gap: 10 },
  fail: { minHeight: 96, alignItems: "center", justifyContent: "center", gap: 8 },
  text: { fontSize: fontSize.sub, lineHeight: lineHeight.sub, color: color.muted },
  retry: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink, textDecorationLine: "none" },
  retryDisabled: { color: color.chevron },
  retryHit: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
});
