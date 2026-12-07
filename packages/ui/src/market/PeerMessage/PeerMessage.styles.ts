import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2, s8, s12 } from "../../scale";
import { weight } from "../../typography";

/** 시안 PeerTalk 보드: 최대 250, 이름 11 / 600 muted, 말 13 / 19, 모서리 14, 안쪽 8 / 12, 이름과 사이 2 */
export const MAX_WIDTH = 250;
export const NAME_SIZE = 11;

export const styles = StyleSheet.create({
  wrap: { maxWidth: MAX_WIDTH, gap: s2 },
  theirs: { alignSelf: "flex-start", alignItems: "flex-start" },
  mine: { alignSelf: "flex-end", alignItems: "flex-end" },
  name: { fontSize: NAME_SIZE, fontWeight: weight.semibold, color: color.muted },
  bubble: { paddingVertical: s8, paddingHorizontal: s12, borderRadius: 14 },
  text: { fontSize: fontSize.sub2, lineHeight: 19, color: color.ink },
});
