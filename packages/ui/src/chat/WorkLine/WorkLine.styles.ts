import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s6 } from "../../scale";

/**
 * 시안 ChatWaitActivity, ChatWaitSlow, ChatStreaming 보드 (DR-90): 위 말풍선과 사이 6 (목록 간격 16에서 -10), 안쪽 왼쪽 6.
 * 아이콘 14 muted + 사이 6 + 글 12 / 17 muted. 둘째 줄은 왼쪽 20 (아이콘 14 + 6) 들여 쓴다. 답 중간이면 끝에 점 4 x 3 muted (왼쪽 2).
 */
export const ICON = 14;
export const SLOW_INDENT = 20;
export const MARGIN_TOP = -10;
export const FADE_MS = 150;
export const DOT_LEFT = s2;

export const styles = StyleSheet.create({
  wrap: { alignSelf: "flex-start", marginTop: MARGIN_TOP, gap: s2, paddingHorizontal: s6 },
  line: { flexDirection: "row", alignItems: "center", gap: s6 },
  text: { fontSize: fontSize.small, lineHeight: 17, color: color.muted },
  slow: { fontSize: fontSize.small, lineHeight: 17, color: color.muted, paddingLeft: SLOW_INDENT },
  dots: { marginLeft: DOT_LEFT },
});
