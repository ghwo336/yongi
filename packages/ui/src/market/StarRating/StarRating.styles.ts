import { StyleSheet } from "react-native";
import { size } from "../../tokens";

/** 시안 DealDone 보드: 별 30 (문서는 26), 누름 칸 44 x 44, 칸 사이 가로로 고르게, 빈 별 테두리 1.6 chevron, 흰 바탕 (MoreStates), 채운 별은 강조색 채움과 테두리 */
export const STAR = 30;
export const STROKE = 1.6;
/** DevAnswers1210 거래 상세 별점 묶음: 별 26, 사이 14, 선 1.8. 칸은 별 크기 그대로고 누름 영역은 hitSlop으로 44를 채운다 (가로는 사이 14 안에서 겹치지 않게 7씩) */
export const STAR_COMPACT = 26;
export const STROKE_COMPACT = 1.8;
export const GAP_COMPACT = 14;
export const COMPACT_HIT_SLOP = { top: 9, bottom: 9, left: 7, right: 7 } as const;
export const STAR_PATH = "M12 3l2.6 5.6 6 .6-4.5 4 1.3 6-5.4-3.2L6.6 19l1.3-6-4.5-4 6-.6z";

export const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between" },
  rowCompact: { flexDirection: "row", gap: GAP_COMPACT },
  cellCompact: { width: STAR_COMPACT, height: STAR_COMPACT, alignItems: "center", justifyContent: "center" },
  cell: { width: size.touchMin, height: size.touchMin, alignItems: "center", justifyContent: "center" },
});
