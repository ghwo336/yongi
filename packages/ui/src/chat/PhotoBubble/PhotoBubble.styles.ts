import { StyleSheet } from "react-native";
import { color, fontSize, opacity, radius } from "../../tokens";
import { s6 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 PhotoSent, PhotoAsk, PhotoStates 보드 (2026-12-08c).
 * 한 장: 비율 그대로, 폭 210까지, 긴 변 280까지, 모서리 20, 안쪽 선 1 (ink 8%).
 * 여러 장: 칸 110, 사이 3, 칸 모서리 4, 바깥 모서리 20. 두 장 110x150 나란히, 세 장 왼쪽 110x223 + 오른쪽 110x110 둘, 네 장 2x2.
 * 지남과 못 불러옴: surface 210x120 모서리 20.
 * 색 코드는 tokens에만 두므로 안쪽 선은 ink에 opacity를 준 겹으로 그린다.
 */
export const SINGLE_MAX_WIDTH = 210;
export const SINGLE_MAX_LONG_EDGE = 280;
export const CELL = 110;
export const GAP = 3;
export const CELL_RADIUS = 4;
export const TWO_HEIGHT = 150;
/** 세 장의 왼쪽 큰 칸 높이: 오른쪽 두 칸 110 x 2 + 사이 3 */
export const TALL_HEIGHT = CELL * 2 + GAP;
export const OUTER_RADIUS = radius.bubble;
export const PLACEHOLDER_WIDTH = 210;
export const PLACEHOLDER_HEIGHT = 120;
export const PLACEHOLDER_ICON = 22;
export const RING_OPACITY = 0.08;

export const styles = StyleSheet.create({
  wrap: { alignSelf: "flex-end", borderRadius: OUTER_RADIUS, overflow: "hidden" },
  grid: { flexDirection: "row", gap: GAP },
  column: { gap: GAP },
  cell: { overflow: "hidden", borderRadius: CELL_RADIUS, backgroundColor: color.surface },
  single: { overflow: "hidden", backgroundColor: color.surface },
  image: { width: "100%", height: "100%" },
  pressed: { opacity: opacity.pressed },
  ring: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: OUTER_RADIUS, borderWidth: 1, borderColor: color.ink, opacity: RING_OPACITY },
  placeholder: {
    alignSelf: "flex-end",
    width: PLACEHOLDER_WIDTH,
    height: PLACEHOLDER_HEIGHT,
    borderRadius: OUTER_RADIUS,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: s6,
  },
  placeholderText: { fontSize: fontSize.sub2, color: color.muted },
  retryText: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink },
});
