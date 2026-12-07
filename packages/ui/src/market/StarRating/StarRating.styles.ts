import { StyleSheet } from "react-native";
import { size } from "../../tokens";

/** 시안 DealDone 보드: 별 30 (문서는 26), 누름 칸 44 x 44, 칸 사이 가로로 고르게, 빈 별 테두리 1.6 chevron, 흰 바탕 (MoreStates), 채운 별은 강조색 채움과 테두리 */
export const STAR = 30;
export const STROKE = 1.6;
export const STAR_PATH = "M12 3l2.6 5.6 6 .6-4.5 4 1.3 6-5.4-3.2L6.6 19l1.3-6-4.5-4 6-.6z";

export const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between" },
  cell: { width: size.touchMin, height: size.touchMin, alignItems: "center", justifyContent: "center" },
});
