import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { weight } from "../../typography";

/** 시안 SellDraft, DealBuyer 보드: 칸 62 (문서는 64), 모서리 12, 사이 6 (문서는 8), 더하기 칸은 점선 1.5, 사진 자리 바탕은 surface */
export const CELL = 62;
export const GAP = 6;
export const PLUS = 20;

export const styles = StyleSheet.create({
  /**
   * 가로 ScrollView는 기본이 flexGrow 1이라, 카드(세로 칸) 안에서 남는 높이를 먹어 카드 높이가 수천으로 불었다
   * (실기기 겹침, 줄이 62인데 카드 칸이 2000 넘게 잡힘). 줄 높이는 칸 높이(62)만큼만.
   */
  scroll: { flexGrow: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: GAP },
  cell: { width: CELL, height: CELL, borderRadius: radius.iconBox, backgroundColor: color.surface, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  image: { width: CELL, height: CELL },
  /** MoreStates: 올리는 중과 실패 칸은 흰 바탕 (올리는 중은 테두리 1 line, 실패는 1.5 danger) */
  /** 올리는 중 칸 (DevAnswers1209d): 바탕 photoWait(#EEF0F2), 테두리 없음 */
  uploading: { backgroundColor: color.photoWait },
  failed: { backgroundColor: color.bg, borderWidth: 1.5, borderColor: color.danger },
  add: { width: CELL, height: CELL, borderRadius: radius.iconBox, borderWidth: 1.5, borderStyle: "dashed", borderColor: color.switchOff, alignItems: "center", justifyContent: "center" },
  /** DR-89 사진 0장 안내: 12, 줄 높이 17, 두 줄 사이 2. 첫 줄 600 ink, 둘째 줄 muted */
  emptyText: { flexShrink: 1, gap: 2 },
  emptyTitle: { fontSize: fontSize.small, lineHeight: 17, color: color.ink, fontWeight: weight.semibold },
  emptyHelp: { fontSize: fontSize.small, lineHeight: 17, color: color.muted },
  /** 사진 줄과 출처 줄 사이 6 (일정 카드 "사진에서" 줄과 같은 자리) */
  withSource: { gap: 6 },
  source: { flexDirection: "row", alignItems: "center", gap: 6 },
  sourceText: { fontSize: fontSize.small, lineHeight: 17, color: color.muted, flexShrink: 1 },
  help: { flexShrink: 1, fontSize: fontSize.sub2, color: color.muted },
});
