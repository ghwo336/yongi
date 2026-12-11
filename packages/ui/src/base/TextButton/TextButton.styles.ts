import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { s6 } from "../../scale";
import { weight } from "../../typography";

export const ICON_GAP = 8;
export const ICON_SIZE = 16;
/** 위 테두리 줄은 높이 40이라 위아래 2씩 넓혀 터치 영역 44를 채운다 */
export const TOP_BORDER_SLOP = 2;

/** compact 높이 36이라 위아래 4씩 넓혀 터치 영역 44 (DR-101) */
export const COMPACT_SLOP = 4;

export const styles = StyleSheet.create({
  /** 가운데 글자 버튼 ("나중에", "파우치 다시 열기"): 높이 44, 글 15 */
  base: { minHeight: size.touchMin, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: ICON_GAP },
  baseText: { fontSize: fontSize.body },
  compact: { minHeight: 36 },
  compactText: { fontSize: fontSize.sub2, fontWeight: weight.semibold },
  /** 상세 맨 아래 내리기 (DR-112): 15/600 */
  strongText: { fontWeight: weight.semibold },
  /** 위 테두리 줄 (상세의 "마루 체인 영수증" 줄): 왼쪽 맞춤, 글 14, 높이 47 */
  topBorder: {
    // 시안은 min-height 40 + 위 여백 6 + 줄 1 (content-box)이라 전체 47
    minHeight: 47,
    justifyContent: "flex-start",
    borderTopWidth: 1,
    borderTopColor: color.line,
    paddingTop: s6,
  },
  topBorderText: { fontSize: fontSize.sub, fontWeight: weight.regular },
});
