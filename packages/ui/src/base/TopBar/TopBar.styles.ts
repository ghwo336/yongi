import { StyleSheet } from "react-native";
import { color, fontSize, opacity, size } from "../../tokens";
import { s4, s8 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Verify, Pick 보드: 옆 8, 뒤로 버튼 44 x 44 (아이콘 22), 글 17 / 600, 머리 높이 44 */
export const BACK_ICON_SIZE = 22;
export const ACTION_MIN_WIDTH = 60;
/** 저장 중 글자 투명도: 화면 문서 note-edit.md "저장 중 (TextButton busy: 글 0.7)". 토큰에 없다. */
export const BUSY_TEXT_OPACITY = 0.7;

export const styles = StyleSheet.create({
  bar: { minHeight: size.touchMin, flexDirection: "row", alignItems: "center", gap: s4, paddingHorizontal: s8 },
  back: { width: size.touchMin, height: size.touchMin, alignItems: "center", justifyContent: "center" },
  backDisabled: { opacity: opacity.backDisabled },
  title: { flexShrink: 1, flexGrow: 1, fontSize: fontSize.header, fontWeight: weight.semibold, color: color.ink },
  /** 시안 NoteEdit: 글자 버튼 최소 폭 60, 높이 44, 왼쪽 15 muted, 오른쪽 15 / 600 ink, 제목은 가운데 */
  action: { minWidth: ACTION_MIN_WIDTH, height: size.touchMin, alignItems: "center", justifyContent: "center" },
  leftActionText: { fontSize: fontSize.body, color: color.muted },
  rightActionText: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  actionRow: { flexDirection: "row", alignItems: "center", gap: s4 },
  rightActionBusy: { opacity: BUSY_TEXT_OPACITY },
  rightActionDisabled: { color: color.chevron },
  titleCenter: { textAlign: "center" },
  spacer: { flexGrow: 1 },
});
