import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { weight } from "../../typography";

/**
 * 시안 Pick, InputError, DisputeSheet 보드.
 * 한 줄 칸: 높이 52, 모서리 16, 바탕 surface, 테두리 1 line, 글 16.
 * 오류: 테두리 1.5 danger, 아래 12 danger 한 줄.
 * 여러 줄: 최소 높이 72, 모서리 14, 라벨 안 보임, 글 14 (문서는 96, 시안은 72: 시안을 따른다).
 */
export const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  input: {
    height: size.inputHeight,
    paddingHorizontal: 16,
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
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.field,
    fontSize: fontSize.sub,
    textAlignVertical: "top",
  },
  /** 시안 ComponentStates 초점: 테두리 1.5 ink, 바탕 흰색 */
  inputFocus: { borderWidth: 1.5, borderColor: color.ink, backgroundColor: color.bg },
  /** 시안 ComponentStates 비활성: 바탕, 테두리 그대로, 글 #A3A9B0 */
  inputDisabled: { color: color.chevron },
  inputError: { borderWidth: 1.5, borderColor: color.danger },
  help: { fontSize: fontSize.small, color: color.muted },
  error: { fontSize: fontSize.small, color: color.danger },
});
