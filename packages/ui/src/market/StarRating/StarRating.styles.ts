import { StyleSheet } from "react-native";
import { size } from "../../tokens";

/** 시안 DealDone 보드: 별 30 (문서는 26), 누름 칸 44 x 44, 칸 사이 가로로 고르게, 빈 별 테두리 1.8 */
export const STAR = 30;
export const STROKE = 1.8;
export const STAR_PATH = "M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z";

export const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between" },
  cell: { width: size.touchMin, height: size.touchMin, alignItems: "center", justifyContent: "center" },
});
