import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { weight } from "../../typography";
import { s8, s10, s14 } from "../../scale";

/** 시안 Offline 보드: 검정 바탕, 모서리 14, 안쪽 10 x 14, 아이콘 18, 글 13 */
export const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: s10,
    paddingVertical: s10,
    paddingHorizontal: s14,
    borderRadius: radius.field,
    backgroundColor: color.ink,
  },
  /** DR-67 띠: 끝에서 끝, 높이 40 (위 안전 영역은 그 위에 더한다), 모서리 없음, 가운데, 사이 8 */
  band: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: s8, backgroundColor: color.ink },
  bandText: { fontWeight: weight.semibold },
  text: { flexShrink: 1, fontSize: fontSize.sub2, color: color.bg },
});

export const BAND_HEIGHT = 40;
export const BAND_ICON = 14;
