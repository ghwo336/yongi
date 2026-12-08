import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { s8, s14 } from "../../scale";

/** 누르는 동안 투명도 (DR-79, DR-30 규칙) */
export const PRESSED_OPACITY = 0.6;

/** 돋보기 아이콘 18 (시안 NotesHome, NotesSearch) */
export const SEARCH_ICON_SIZE = 18;

/**
 * 시안 NotesHome, NotesSearch: 높이 44, 모서리 22, 쉬는 때 바탕 surface 테두리 없음,
 * 초점은 1.5 ink 테두리 + 흰 바탕, 안쪽 0 / 14, 돋보기와 글 사이 8, 글 15.
 */
export const styles = StyleSheet.create({
  field: {
    height: size.pillHeight,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    paddingHorizontal: s14,
    flexDirection: "row",
    alignItems: "center",
    gap: s8,
  },
  focused: { borderWidth: 1.5, borderColor: color.ink, backgroundColor: color.bg },
  input: { flexGrow: 1, flexShrink: 1, padding: 0, fontSize: fontSize.body, color: color.ink },
  placeholderText: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, color: color.chevron },
  valueText: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, color: color.ink },
});
