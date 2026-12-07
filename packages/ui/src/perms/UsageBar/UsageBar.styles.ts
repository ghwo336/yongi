import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s6 } from "../../scale";
import { tabularNums } from "../../typography";

/** 시안 Perms 보드: 옆 2, 글 13, 막대 높이 6 모서리 3 (바탕 usageTrack, 채움 accent), 사이 6 */
export const BAR_HEIGHT = 6;

export const styles = StyleSheet.create({
  block: { paddingHorizontal: s2, gap: s6 },
  labels: { flexDirection: "row", justifyContent: "space-between" },
  used: { fontSize: fontSize.sub2, color: color.ink, ...tabularNums },
  limit: { fontSize: fontSize.sub2, color: color.muted, ...tabularNums },
  track: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: color.usageTrack },
  fill: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2 },
});
