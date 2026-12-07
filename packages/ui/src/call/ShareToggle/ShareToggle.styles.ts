import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s10 } from "../../scale";

/**
 * 시안 RefundConfirm 보드: 상자 18, 글 14, 사이 10, 행 최소 높이 28.

 * DR-42: 상자 18, 모서리 7, 안 켠 테두리 chevron (MoreStates). 보드의 24 / 체크 15는 DECISIONS의 18을 따랐다.
 * 행 전체를 눌러 터치 영역 44를 채운다 (위아래 hitSlop 8).
 */
export const BOX = 18;
export const BOX_RADIUS = 7;
export const ROW_SLOP = 8;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s10, minHeight: 28 },
  box: { width: BOX, height: BOX, borderRadius: BOX_RADIUS, borderWidth: 1.5, borderColor: color.chevron, alignItems: "center", justifyContent: "center" },
  label: { fontSize: fontSize.sub, color: color.ink },
});
