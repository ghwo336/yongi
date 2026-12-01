import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { weight } from "../../typography";

export const ICON_GAP = 8;
export const ICON_SIZE = 16;

export const styles = StyleSheet.create({
  /** 가운데 글자 버튼 ("나중에", "파우치 다시 열기"): 높이 44, 글 15 */
  base: { minHeight: size.touchMin, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: ICON_GAP },
  baseText: { fontSize: fontSize.body },
  /** 위 테두리 줄 (상세의 "마루 체인 영수증" 줄): 왼쪽 맞춤, 글 14, 높이 40 */
  topBorder: {
    minHeight: 40,
    justifyContent: "flex-start",
    borderTopWidth: 1,
    borderTopColor: color.line,
    paddingTop: 6,
  },
  topBorderText: { fontSize: fontSize.sub, fontWeight: weight.regular },
});
