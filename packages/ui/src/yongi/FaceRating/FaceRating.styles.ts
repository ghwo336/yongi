import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s2, s6 } from "../../scale";

/** 시안 OrderDone 보드: 칸 셋이 반씩, 사이 6, 높이 72, 모서리 15, 흰 바탕. 얼굴 36, 글 12 회색, 사이 2 */
export const FACE = 36;
export const TILE_HEIGHT = 72;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: s6 },
  tile: {
    flex: 1,
    height: TILE_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: s2,
    borderRadius: radius.cardInner,
    backgroundColor: color.bg,
  },
  label: { fontSize: fontSize.small, color: color.muted },
});
