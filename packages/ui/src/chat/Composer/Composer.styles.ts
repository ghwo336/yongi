import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius, shadow, size } from "../../tokens";
import { weight } from "../../typography";
import { s2, s4, s6, s8, s16, s18 } from "../../scale";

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
export const STOP_SQUARE = 12;
/**
 * 사진 버튼 (시안 PhotoAttach, PhotoAttachKeyboard, PhotoStates 보드, DR-86): 40 원 (바탕 없음), 아이콘 22,
 * 왼쪽 여백 4, 버튼과 입력칸 사이 2, 눌림 크기 0.97 (DR-91). 이 버튼이 있거나 위 자리(top)가 있으면 입력 줄 안쪽 높이 52 (보드),
 * 없으면 기존대로 테두리 포함 52. 위 자리가 있으면 모서리 24.
 */
export const ATTACH = 40;
export const ATTACH_ICON = 22;
export const ATTACH_HIT_SLOP = (TOUCH - ATTACH) / 2;
export const TOP_RADIUS = 24;
export const ROW_HEIGHT = 52;
/** 마이크와 보내기 크로스페이드 (docs 움직임 표: 100ms, DR-91) */
export const CROSSFADE_MS = 100;
/** 두 버튼이 겹쳐 서는 자리: 마이크 40 = 보내기 36 + 옆 2 + 2 */
export const SLOT = MIC;

/**
 * 답하는 중 띠 (시안 AskSellerQuote, DevAnswers1209f 둘째 타일, DR-102): 입력칸 맨 위, 높이 34, 회색(surface) 바탕, 안쪽 0 8 0 16, 사이 6.
 * reply 아이콘 14 muted + 글 12 muted (이름은 굵게 ink) + 오른쪽 x (close 16 muted). x는 보이는 24 x 34에 눌림 영역을 넓혀 44를 채운다.
 */
export const BAND_HEIGHT = 34;
export const BAND_ICON = 14;
export const BAND_CANCEL_ICON = 16;
export const BAND_CANCEL_WIDTH = 24;
export const BAND_CANCEL_HIT_SLOP = { top: (TOUCH - BAND_HEIGHT) / 2, bottom: (TOUCH - BAND_HEIGHT) / 2, left: (TOUCH - BAND_CANCEL_WIDTH) / 2, right: (TOUCH - BAND_CANCEL_WIDTH) / 2 };

export const styles = StyleSheet.create({
  band: { height: BAND_HEIGHT, flexDirection: "row", alignItems: "center", gap: s6, paddingLeft: s16, paddingRight: s8, backgroundColor: color.surface },
  bandText: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.small, lineHeight: lineHeight.tight, color: color.muted },
  bandEmphasis: { fontWeight: weight.bold, color: color.ink },
  bandCancel: { width: BAND_CANCEL_WIDTH, height: BAND_HEIGHT, alignItems: "center", justifyContent: "center" },
  shell: {
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    shadowColor: shadow.input.color,
    shadowOffset: { width: shadow.input.offsetX, height: shadow.input.offsetY },
    shadowRadius: shadow.input.blur / 2,
    shadowOpacity: 1,
  },
  shellTop: { borderRadius: TOP_RADIUS },
  row: { height: size.inputHeight - 2, flexDirection: "row", alignItems: "center", gap: s6, paddingRight: s6 },
  rowExtras: { height: ROW_HEIGHT },
  rowEmpty: { paddingLeft: s8 },
  rowTyping: { paddingLeft: s18 },
  rowAttach: { gap: s2, paddingLeft: s4 },
  attach: { width: ATTACH, height: ATTACH, borderRadius: ATTACH / 2, alignItems: "center", justifyContent: "center" },
  spacer: { width: 8 },
  input: { flexGrow: 1, flexShrink: 1, minWidth: 0, padding: 0, fontSize: fontSize.body, color: color.ink },
  slot: { width: SLOT, height: SLOT },
  layer: { position: "absolute", left: 0, top: 0, width: SLOT, height: SLOT, alignItems: "center", justifyContent: "center" },
  mic: { width: MIC, height: MIC, borderRadius: MIC / 2, backgroundColor: color.ink, alignItems: "center", justifyContent: "center" },
  /** 멈추기 (ChatWaitStart 보드): ink 원 40(마이크와 같은 자리) 안에 흰 네모 12, 모서리 3 */
  stopSquare: { width: STOP_SQUARE, height: STOP_SQUARE, borderRadius: 3, backgroundColor: color.bg },
  send: { width: SEND, height: SEND, borderRadius: SEND / 2, alignItems: "center", justifyContent: "center" },
});
