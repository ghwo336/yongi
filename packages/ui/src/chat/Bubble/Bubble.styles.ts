import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s4, s10, s16 } from "../../scale";

/** 시안 Home, Confirm 보드: 모서리 20, 안쪽 11 / 16, 글 15 / 22. 나는 최대 280, 용이는 글만이면 300, 안에 부품이 있으면 320 */
export const MAX_WIDTH = { me: 280, yongi: 300, yongiWithChildren: 320 } as const;

/** 용이 글 타이핑: 전체 0.5초 이하 (docs 움직임 표), 한 번에 갱신하는 간격 */
export const REVEAL_MAX_MS = 500;
export const REVEAL_TICK_MS = 33;

/** 기다림 말풍선 높이 (DR-94). 한 줄 글 말풍선과 같다 */
export const WAITING_HEIGHT = 44;

export const styles = StyleSheet.create({
  wrap: { gap: s4 },
  wrapMe: { alignSelf: "flex-end", alignItems: "flex-end" },
  wrapYongi: { alignSelf: "flex-start", alignItems: "flex-start" },
  bubble: { gap: s10, paddingVertical: 11, paddingHorizontal: s16, borderRadius: radius.bubble },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body },
  textMe: { color: color.bg },
  textYongi: { color: color.ink },
  /** 기다림 말풍선 (ChatWaitStart 보드, DR-94): 안쪽 18 18, 점 8, 높이 44 (한 줄 글 말풍선 11 + 22 + 11과 같아야 점이 글로 바뀔 때 튀지 않는다) */
  waiting: { paddingVertical: 18, paddingHorizontal: 18, height: WAITING_HEIGHT },
  /** 아직 안 드러난 글: 자리만 차지한다 */
  unrevealed: { color: "transparent" },
  footnote: { fontSize: fontSize.small, color: color.muted },
});
