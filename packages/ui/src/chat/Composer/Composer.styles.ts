import { StyleSheet } from "react-native";
import { color, fontSize, radius, shadow, size } from "../../tokens";

/**
 * 시안 Home, ComposerTyping 보드: 높이 52, 모서리 26, 테두리 1 line, 그림자는 tokens.
 * 빈 칸: 왼쪽 8 + 빈 칸 8, 마이크 40 (검정 원, 흰 마이크 18). 글이 있으면 왼쪽 18, 보내기 36 (accent 원, 흰 위 화살표 18 / 2, 옆 2).
 */
export const MIC = 40;
export const SEND = 36;
export const ICON = 18;
/** 터치 영역 44 이상 (ui/base/_index.md). 보이는 크기는 그대로 두고 눌림 영역만 넓힌다: 마이크 40 -> 44, 보내기 36 -> 44. */
export const TOUCH = 44;
export const MIC_HIT_SLOP = (TOUCH - MIC) / 2;
export const SEND_HIT_SLOP = (TOUCH - SEND) / 2;
export const SEND_STROKE = 2;

export const styles = StyleSheet.create({
  bar: {
    height: size.inputHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 6,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    shadowColor: shadow.input.color,
    shadowOffset: { width: shadow.input.offsetX, height: shadow.input.offsetY },
    shadowRadius: shadow.input.blur / 2,
    shadowOpacity: 1,
  },
  barEmpty: { paddingLeft: 8 },
  barTyping: { paddingLeft: 18 },
  spacer: { width: 8 },
  input: { flexGrow: 1, flexShrink: 1, minWidth: 0, padding: 0, fontSize: fontSize.body, color: color.ink },
  mic: { width: MIC, height: MIC, borderRadius: MIC / 2, backgroundColor: color.ink, alignItems: "center", justifyContent: "center" },
  send: { width: SEND, height: SEND, marginHorizontal: 2, borderRadius: SEND / 2, alignItems: "center", justifyContent: "center" },
});
