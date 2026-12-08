import { StyleSheet } from "react-native";
import { color, opacity } from "../../tokens";

/**
 * 시안 PhotoStates, PhotoTrayUploading 보드 (2026-12-08c): 칸 64, 모서리 14, 안쪽 선 1 (ink 8%).
 * 빼기 원 22 (ink 바탕, 흰 테두리 2, 흰 x 12), 칸 오른쪽 위에서 6 밖으로, 눌림 영역 44.
 * 올리는 중: 흰 0.6 덮개 + 점 6x3 muted. 실패: 흰 0.72 덮개 + refresh 22 danger + 안쪽 테두리 1.5 danger.
 * 색 코드는 tokens에만 두므로 덮개와 선은 불투명 색에 opacity를 준 겹으로 그린다.
 */
export const SIZE = 64;
export const RADIUS = 14;
export const REMOVE = 22;
export const REMOVE_OFFSET = -6;
export const REMOVE_BORDER = 2;
export const REMOVE_ICON = 12;
export const REMOVE_ICON_STROKE = 2.4;
export const REMOVE_HIT_SLOP = 11;
export const RETRY_ICON = 22;
export const RETRY_ICON_STROKE = 2;
export const UPLOADING_VEIL = 0.6;
export const FAILED_VEIL = 0.72;
export const RING_OPACITY = 0.08;
export const RING_WIDTH = 1;
export const FAILED_RING_WIDTH = 1.5;

export const styles = StyleSheet.create({
  wrap: { width: SIZE, height: SIZE, flexShrink: 0 },
  fill: { ...StyleSheet.absoluteFill },
  frame: { ...StyleSheet.absoluteFill, borderRadius: RADIUS, overflow: "hidden" },
  image: { ...StyleSheet.absoluteFill, backgroundColor: color.surface },
  veil: { ...StyleSheet.absoluteFill, backgroundColor: color.bg },
  veilUploading: { opacity: UPLOADING_VEIL },
  veilFailed: { opacity: FAILED_VEIL },
  center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  ring: { ...StyleSheet.absoluteFill, borderRadius: RADIUS, borderWidth: RING_WIDTH, borderColor: color.ink, opacity: RING_OPACITY },
  ringFailed: { borderWidth: FAILED_RING_WIDTH, borderColor: color.danger, opacity: 1 },
  remove: {
    position: "absolute",
    top: REMOVE_OFFSET,
    right: REMOVE_OFFSET,
    width: REMOVE,
    height: REMOVE,
    borderRadius: REMOVE / 2,
    borderWidth: REMOVE_BORDER,
    borderColor: color.bg,
    backgroundColor: color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  removePressed: { opacity: opacity.pressed },
});
