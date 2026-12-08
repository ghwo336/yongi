import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4 } from "../../scale";
import { weight } from "../../typography";

/** 아이콘 14 (시안 NoteInChat, WebResult) */
export const MARK_ICON_SIZE = 14;
/** 누르는 동안 투명도 (DR-79, DR-30 규칙) */
export const PRESSED_OPACITY = 0.6;
/** 최소 높이 28이라 위아래 8씩 넓혀 터치 영역 44를 채운다 */
export const MARK_HIT_SLOP = { top: 8, bottom: 8 } as const;

/**
 * 시안 NoteInChat, WebResult: 아이콘 14 muted + 글 12 muted, 아이콘과 글 사이 5, 최소 높이 28, 좌우 안쪽 4.
 * 위 말풍선과 사이 6: 목록 간격 16에서 -10 (marginTop). 링크 글은 ink 600.
 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28, paddingHorizontal: s4, marginTop: -10 },
  start: { alignSelf: "flex-start" },
  end: { alignSelf: "flex-end" },
  text: { flexShrink: 1, fontSize: fontSize.small, color: color.muted },
  link: { color: color.ink, fontWeight: weight.semibold },
  linkGone: { color: color.muted },
});
