import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 MainPeerCard, PeerThread 보드 (2026-12-08e): 최대 270, 이름 11 / 600 muted, 모서리 16, 안쪽 9 / 13, 이름과 사이 2.
 * 글은 대화 카드 안 13 / 19, 이야기 화면 15 / 22 (PeerMessage `size`).
 */
export const MAX_WIDTH = 270;
export const NAME_SIZE = 11;

export const styles = StyleSheet.create({
  wrap: { maxWidth: MAX_WIDTH, gap: s2 },
  theirs: { alignSelf: "flex-start", alignItems: "flex-start" },
  mine: { alignSelf: "flex-end", alignItems: "flex-end" },
  name: { fontSize: NAME_SIZE, fontWeight: weight.semibold, color: color.muted },
  bubble: { paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16 },
  text: { color: color.ink },
});

export const SIZES = {
  card: { fontSize: fontSize.sub2, lineHeight: 19 },
  full: { fontSize: fontSize.body, lineHeight: 22 },
} as const;
