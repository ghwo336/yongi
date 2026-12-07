import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { s8, s10, s12 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 WebLogin, WebLoginShared 보드 (2026-12-07b, DECISIONS 3절 WebTopBar).
 * 위 안전 영역, 양옆 8, 아래 10, 사이 8, 아래 선 1 line, 흰 바탕.
 * 첫 줄 최소 높이 44: "끝내기" 15 / 600 (최소 폭 64), 가운데 자물쇠 15 + 주소 15 / 600 (사이 5), 오른쪽은 같은 폭 빈 자리.
 * 안내 판: surface 모서리 14 안쪽 8 / 12 사이 8, 양옆 8, 용이 24 + 13 / 600 + 12 회색 (두 글 사이 1).
 */
export const SIDE_MIN = 64;
export const LOCK_ICON = 15;
export const HELPER_SIZE = 24;
export const ROW_HEIGHT = size.touchMin;

export const styles = StyleSheet.create({
  bar: {
    gap: s8,
    paddingHorizontal: s8,
    paddingBottom: s10,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
    backgroundColor: color.bg,
  },
  row: { flexDirection: "row", alignItems: "center", minHeight: ROW_HEIGHT },
  close: { minWidth: SIDE_MIN, height: ROW_HEIGHT, alignItems: "center", justifyContent: "center" },
  closeLabel: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  center: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  host: { flexShrink: 1, fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  side: { minWidth: SIDE_MIN },
  notice: {
    marginHorizontal: s8,
    flexDirection: "row",
    alignItems: "center",
    gap: s8,
    paddingVertical: s8,
    paddingHorizontal: s12,
    borderRadius: radius.field,
    backgroundColor: color.surface,
  },
  noticeTexts: { flexShrink: 1, gap: 1 },
  helping: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.ink },
  privacy: { fontSize: fontSize.small, color: color.muted },
});
