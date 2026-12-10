import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius } from "../../tokens";
import { s2, s6, s8, s10, s16 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Confirm, CardStates 보드: 회색 껍데기 모서리 20, 안쪽 11 / 16, 사이 10, 최대 320. 흰 판 안 줄 사이 8, 버튼 둘은 반씩 사이 8 */
export const MAX_WIDTH = 320;
/** 지남은 카드 전체 투명도 0.5 (CardStates 보드) */
export const EXPIRED_OPACITY = 0.5;
export const RESULT_ICON_SIZE = 14;
/** 결과 줄의 아이콘 선 두께 (CardStates 보드 2) */
export const RESULT_ICON_STROKE = 2;

export const styles = StyleSheet.create({
  shell: {
    alignSelf: "flex-start",
    maxWidth: MAX_WIDTH,
    gap: s10,
    paddingVertical: 11,
    paddingHorizontal: s16,
    borderRadius: radius.card,
    backgroundColor: color.surface,
  },
  /** 버튼 하나(CallBlocked 보드: 너비 100%, 최대 320)와 씀, 지남(CardStates 보드: 너비 320)은 최대 너비까지 꽉 찬다 */
  wide: { width: "100%" },
  expired: { opacity: EXPIRED_OPACITY },
  say: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
  lines: { gap: s8 },
  buttons: { flexDirection: "row", gap: s8 },
  /** 글자 크기만큼은 차지한다 (flex: 1은 기준 0이라 껍데기가 글에 맞춰 줄 때 버튼이 찌그러졌다). 남는 폭은 반씩 */
  slot: { flexGrow: 1, flexBasis: "auto" },
  result: { flexDirection: "row", alignItems: "center", gap: s6 },
  resultLabel: { fontSize: fontSize.sub2, color: color.muted, fontWeight: weight.regular },
  /** DR-104: 껍데기 사이 10은 두고 위 -6, 카드 버튼과 4 (시안대로) */
  textButton: { alignItems: "center", marginTop: -6 },
  buttonNote: { alignSelf: "center", fontSize: fontSize.small, lineHeight: lineHeight.tight, color: color.muted, textAlign: "center" },
  signCancel: { fontSize: fontSize.small, lineHeight: lineHeight.tight, color: color.muted, paddingHorizontal: s2 },
});
