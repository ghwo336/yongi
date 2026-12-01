import { StyleSheet } from "react-native";
import { color } from "../../tokens";

/**
 * 시안 보드 값.
 * ring: 바깥 원이 size, 안 그림은 40 (대화 머리 56 / 40).
 * tint: 그림이 size, 바깥 원은 120 (그림 88). surface: 그림이 size, 바깥 원은 그림의 1.4배 (나 화면 80 / 112).
 * dim(쉬는 중): 투명도 0.55 (Paused 보드).
 */
export const RING_ART_RATIO = 40 / 56;
export const TINT_RATIO = 120 / 88;
export const SURFACE_RATIO = 112 / 80;
export const DIM_OPACITY = 0.55;

export const styles = StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center" },
  ring: { borderWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  surface: { backgroundColor: color.surface },
});
