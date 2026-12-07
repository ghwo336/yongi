import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";

/** 시안 SellDraft, DealBuyer 보드: 칸 62 (문서는 64), 모서리 12, 사이 6 (문서는 8), 더하기 칸은 점선 1.5, 사진 자리 바탕은 surface */
export const CELL = 62;
export const GAP = 6;
export const PLUS = 20;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: GAP },
  cell: { width: CELL, height: CELL, borderRadius: radius.iconBox, backgroundColor: color.surface, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  image: { width: CELL, height: CELL },
  /** MoreStates: 올리는 중과 실패 칸은 흰 바탕 (올리는 중은 테두리 1 line, 실패는 1.5 danger) */
  uploading: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.line },
  failed: { backgroundColor: color.bg, borderWidth: 1.5, borderColor: color.danger },
  add: { width: CELL, height: CELL, borderRadius: radius.iconBox, borderWidth: 1.5, borderStyle: "dashed", borderColor: color.switchOff, alignItems: "center", justifyContent: "center" },
  help: { flexShrink: 1, fontSize: fontSize.sub2, color: color.muted },
});
