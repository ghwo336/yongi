import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s4, s10, s16 } from "../../scale";

/** 시안 Home, Confirm 보드: 모서리 20, 안쪽 11 / 16, 글 15 / 22. 나는 최대 280, 용이는 글만이면 300, 안에 부품이 있으면 320 */
export const MAX_WIDTH = { me: 280, yongi: 300, yongiWithChildren: 320 } as const;

/** 용이 글 타이핑: 전체 0.5초 이하 (docs 움직임 표), 한 번에 갱신하는 간격 */
export const REVEAL_MAX_MS = 500;
export const REVEAL_TICK_MS = 33;

export const styles = StyleSheet.create({
  wrap: { gap: s4 },
  wrapMe: { alignSelf: "flex-end", alignItems: "flex-end" },
  wrapYongi: { alignSelf: "flex-start", alignItems: "flex-start" },
  bubble: { gap: s10, paddingVertical: 11, paddingHorizontal: s16, borderRadius: radius.bubble },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  textMe: { color: color.bg },
  textYongi: { color: color.ink },
  /** 기다림 말풍선 (ChatWaitStart 보드): 안쪽 15 18, 점만 */
  waiting: { paddingVertical: 15, paddingHorizontal: 18 },
  /** 아직 안 드러난 글: 자리만 차지한다 */
  unrevealed: { color: "transparent" },
  footnote: { fontSize: fontSize.small, color: color.muted },
});
