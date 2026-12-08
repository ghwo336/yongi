import { StyleSheet } from "react-native";
import { color, elevation, fontSize, lineHeight, radius, shadow } from "../../tokens";
import { s2, s10, s14, s16, s20, s34 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 WebLogin, WebLoginShared 보드 (2026-12-07b, DECISIONS 3절 WebHelpBar).
 * 흰 바탕, 위 모서리 24 (radius.helpBar), 위로 그림자 (shadow.helpBar), 안쪽 16 / 20 / 아래 안전 영역 (보드 34), 사이 14.
 * 할 일 하나: 이름 12 / 600 회색 + 글 15 / 22, 사이 2. 보낸 뒤: 꽃색 체크 원 16 + 제목 15 / 600 + 설명 13 회색, 사이 10 (설명 위 2).
 * 읽을 글 없음 줄은 띠 맨 위, 할 일 위 회색 13 (ConnectPartStates 보드).
 */
export const BOTTOM_FALLBACK = s34;
export const CHECK = 16;
export const CHECK_STROKE = 1.8;

export const styles = StyleSheet.create({
  bar: {
    gap: s14,
    paddingTop: s16,
    paddingHorizontal: s20,
    borderTopLeftRadius: radius.helpBar,
    borderTopRightRadius: radius.helpBar,
    backgroundColor: color.bg,
    shadowColor: shadow.helpBar.color,
    shadowOffset: { width: shadow.helpBar.offsetX, height: shadow.helpBar.offsetY },
    shadowRadius: shadow.helpBar.blur / 2,
    shadowOpacity: 1,
    elevation: elevation.sheet,
  },
  task: { gap: s2 },
  taskLabel: { fontSize: fontSize.small, fontWeight: weight.semibold, color: color.muted },
  taskText: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
  note: { fontSize: fontSize.sub2, color: color.muted },
  shared: { flexDirection: "row", alignItems: "flex-start", gap: s10 },
  check: { flexShrink: 0 },
  sharedTexts: { flexShrink: 1, gap: s2 },
  sharedTitle: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sharedDesc: { fontSize: fontSize.sub2, color: color.muted },
});
