import { StyleSheet } from "react-native";
import { color, fontSize, radius, shadow, size } from "../../tokens";
import { s6, s8, s18 } from "../../scale";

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
/** 마이크와 보내기 크로스페이드 (docs 움직임 표: 120ms) */
export const CROSSFADE_MS = 120;
/** 두 버튼이 겹쳐 서는 자리: 마이크 40 = 보내기 36 + 옆 2 + 2 */
export const SLOT = MIC;

export const styles = StyleSheet.create({
  bar: {
    height: size.inputHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: s6,
    paddingRight: s6,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    shadowColor: shadow.input.color,
    shadowOffset: { width: shadow.input.offsetX, height: shadow.input.offsetY },
    shadowRadius: shadow.input.blur / 2,
    shadowOpacity: 1,
  },
  barEmpty: { paddingLeft: s8 },
  barTyping: { paddingLeft: s18 },
  spacer: { width: 8 },
  input: { flexGrow: 1, flexShrink: 1, minWidth: 0, padding: 0, fontSize: fontSize.body, color: color.ink },
  slot: { width: SLOT, height: SLOT },
  layer: { position: "absolute", left: 0, top: 0, width: SLOT, height: SLOT, alignItems: "center", justifyContent: "center" },
  mic: { width: MIC, height: MIC, borderRadius: MIC / 2, backgroundColor: color.ink, alignItems: "center", justifyContent: "center" },
  send: { width: SEND, height: SEND, borderRadius: SEND / 2, alignItems: "center", justifyContent: "center" },
});
