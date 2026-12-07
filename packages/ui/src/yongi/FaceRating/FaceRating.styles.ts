import { StyleSheet } from "react-native";
import { color, fontSize, opacity, radius } from "../../tokens";
import { s2, s6, s12, s14, s16 } from "../../scale";
import { weight } from "../../typography";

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
  /** 누르는 동안 흐림 (DR-30) */
  pressed: { opacity: opacity.pressed },
  /** MoreStates 누른 뒤: 흰 카드 모서리 14, 안쪽 12 / 16, 사이 14, 체크 원 40 good, 글 15 / 600 */
  sent: { flexDirection: "row", alignItems: "center", gap: s14, paddingVertical: s12, paddingHorizontal: s16, borderRadius: radius.field, backgroundColor: color.bg },
  sentCheck: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.good, alignItems: "center", justifyContent: "center" },
  sentLabel: { flexShrink: 1, fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  label: { fontSize: fontSize.small, color: color.muted },
});
