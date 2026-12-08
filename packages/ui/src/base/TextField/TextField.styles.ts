import { StyleSheet } from "react-native";
import { color, elevation, fontSize, radius, shadow, size } from "../../tokens";
import { s6, s8, s12, s14, s16 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 Pick, InputError, DisputeSheet 보드.
 * 한 줄 칸: 높이 52, 모서리 16, 바탕 surface, 테두리 1 line, 글 16.
 * 오류: 테두리 1.5 danger, 아래 12 danger 한 줄.
 * 여러 줄: 최소 높이 72, 모서리 14, 라벨 안 보임, 글 14 (문서는 96, 시안은 72: 시안을 따른다).
 */
export const styles = StyleSheet.create({
  field: { gap: s6 },
  label: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  input: {
    height: size.inputHeight,
    paddingHorizontal: s16,
    borderRadius: radius.fieldLg,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.surface,
    fontSize: fontSize.block,
    color: color.ink,
  },
  amount: { fontSize: fontSize.header, fontWeight: weight.semibold },
  multiline: {
    height: undefined,
    borderWidth: 0,
    minHeight: 72,
    paddingVertical: s12,
    paddingHorizontal: s14,
    borderRadius: radius.field,
    fontSize: fontSize.sub,
    textAlignVertical: "top",
  },
  /**
   * 시안 NoteEdit (grow): 칸이 남은 높이를 채운다. 라벨 13 muted(굵기 없음), 사이 8, 칸 모서리 16, 안쪽 14 / 16, 글 15 / 24, 도움말 13.
   * 초점 모양(테두리 1.5 ink, 그림자)은 inputFocus 그대로. 초점 아닌 때는 DR-79 보드: 테두리 1 line, 흰 바탕, 그림자 없음.
   */
  fieldGrow: { flexGrow: 1, flexShrink: 1, gap: s8 },
  multilineGrow: {
    flexGrow: 1,
    flexShrink: 1,
    paddingVertical: s14,
    paddingHorizontal: s16,
    borderRadius: radius.fieldLg,
    /** 초점 아님 (DR-79 NotePartStates): 테두리 1 line, 흰 바탕, 그림자 없음 */
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    fontSize: fontSize.body,
    lineHeight: 24,
  },
  labelGrow: { fontWeight: weight.regular },
  helpGrow: { fontSize: fontSize.sub2 },
  /** 시안 ComponentStates 초점: 테두리 1.5 ink, 바탕 흰색 */
  inputFocus: {
    borderWidth: 1.5,
    borderColor: color.ink,
    backgroundColor: color.bg,
    shadowColor: shadow.input.color,
    shadowOffset: { width: shadow.input.offsetX, height: shadow.input.offsetY },
    shadowRadius: shadow.input.blur / 2,
    shadowOpacity: 1,
    elevation: elevation.input,
  },
  /** 시안 ComponentStates 비활성: 바탕, 테두리 그대로, 글 #A3A9B0 */
  inputDisabled: { color: color.chevron },
  inputError: { borderWidth: 1.5, borderColor: color.danger },
  help: { fontSize: fontSize.small, color: color.muted },
  error: { fontSize: fontSize.small, color: color.danger },
});
