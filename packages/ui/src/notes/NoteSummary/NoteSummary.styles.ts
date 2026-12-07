import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s8, s16 } from "../../scale";
import { weight } from "../../typography";

/** 용이 그림 24 (시안 NotesHome) */
export const NOTE_SUMMARY_AVATAR = 24;

/** 시안 NotesHome: 바탕 surface, 모서리 20, 안쪽 16, 사이 8. 머리 13 / 600 muted, 본문 15 / 23, 날짜 12 muted. */
export const styles = StyleSheet.create({
  card: { backgroundColor: color.surface, borderRadius: radius.card, padding: s16, gap: s8 },
  head: { flexDirection: "row", alignItems: "center", gap: s8 },
  title: { flexShrink: 1, fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.relaxed, color: color.ink },
  meta: { fontSize: fontSize.small, color: color.muted },
});
