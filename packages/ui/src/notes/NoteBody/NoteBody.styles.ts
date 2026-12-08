import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight } from "../../tokens";
import { s6, s10 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 NoteDoc: 글 15 / 23, 블록 사이 10, 목록 항목 사이 6, 점 5 (위 9), 점과 글 사이 10, 굵게 600.
 * 링크 글은 ink 600 밑줄. (밑줄을 글에서 3 띄우는 것은 RN에 없어 그리지 못한다.)
 */
export const BULLET_SIZE = 5;
export const BULLET_TOP = 9;

export const styles = StyleSheet.create({
  body: { gap: s10 },
  list: { gap: s6 },
  item: { flexDirection: "row", gap: s10 },
  bullet: { width: BULLET_SIZE, height: BULLET_SIZE, borderRadius: 3, backgroundColor: color.ink, marginTop: BULLET_TOP, flexShrink: 0 },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.relaxed, color: color.ink },
  itemText: { flexShrink: 1 },
  bold: { fontWeight: weight.semibold },
  link: { fontWeight: weight.semibold, textDecorationLine: "underline" },
  /** 없어진 문서 (DR-79): chevron 회색 600, 밑줄 없음, 누름 없음 */
  linkGone: { color: color.chevron, fontWeight: weight.semibold, textDecorationLine: "none" },
});
