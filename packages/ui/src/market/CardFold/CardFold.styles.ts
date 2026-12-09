import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4, s8, s10, s12 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 ChatMarketFold, ChatMarketFoldStates 보드 (DR-98): 회색 바탕 모서리 16, 높이 52 이상, 안쪽 8 12 8 8, 사이 10.
 * 사진 36 모서리 10 (사진이 없으면 photoWait 상자에 tag 아이콘), 제목 14 / 600 한 줄, 상태 12 / 17 한 줄 (앞 점 6, 사이 4), 오른쪽 chevron 16.
 */
export const ROW_RADIUS = 16;
export const ROW_MIN_HEIGHT = 52;
export const PHOTO = 36;
export const PHOTO_RADIUS = 10;
export const DOT = 6;
export const CHEVRON = 16;
/** 제목과 상태 사이 1 (시안 값, 간격 척도에 없다) */
export const TEXT_GAP = 1;
/** 상태 글이 바뀔 때 크로스페이드 (motion.md "접힌 줄 글 바뀜", DR-98) */
export const STATUS_FADE_MS = 150;

export const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: s10,
    minHeight: ROW_MIN_HEIGHT,
    paddingTop: s8,
    paddingRight: s12,
    paddingBottom: s8,
    paddingLeft: s8,
    borderRadius: ROW_RADIUS,
    backgroundColor: color.surface,
  },
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO_RADIUS, backgroundColor: color.photoWait, overflow: "hidden", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  image: { width: PHOTO, height: PHOTO },
  texts: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: TEXT_GAP },
  title: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink },
  statusRow: { flexDirection: "row", alignItems: "center", gap: s4 },
  status: { flexShrink: 1, fontSize: fontSize.small, lineHeight: 17, color: color.muted },
  statusGood: { color: color.good },
  chevron: { flexShrink: 0 },
});
