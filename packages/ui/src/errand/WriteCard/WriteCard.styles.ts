import { StyleSheet } from "react-native";
import { color, elevation, fontSize, lineHeight, radius, shadow } from "../../tokens";
import { s4, s6, s8, s10, s12, s14, s16 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 WriteConfirm, ConnectCardStates 보드 (2026-12-07b, DECISIONS 3절 WriteCard).
 * 돈 확인 카드(ConfirmCard)와 일부러 다르다: 흰 바탕, 테두리 1 line, 그림자 input.
 * 이 파일은 ConfirmCard 스타일을 가져다 쓰지 않는다 (둘이 가까워지지 않게).
 * 모서리 20, 안쪽 12 / 16 / 14, 사이 10, 너비 310 (최대 100%). 머리 아이콘 16 + 13 / 600 회색.
 * 줄 사이 6. 본문 판 surface 모서리 12 안쪽 10 / 12 글 14 / 21. 아래 줄 12 회색. 버튼 높이 44 반씩 사이 8.
 */
export const WIDTH = 310;
export const HEADER_ICON = 16;
export const HEADER_ICON_STROKE = 1.8;
export const RESULT_ICON = 14;
export const RESULT_ICON_STROKE = 2;
/** 경고 줄 알림 아이콘 15, 결과 모름 시계 15 (WriteRecipients, WriteUnknown 보드) */
export const ALERT_ICON = 15;
export const UNKNOWN_ICON = 15;
/** 사진 출처 줄 (PhotoToCalendar, PhotoStates 보드, DR-86): image 14 + 12 / 17 muted, 사이 6, foot 위 */
export const SOURCE_ICON = 14;
export const ERROR_ICON_STROKE = 1.8;
export const PLATE_RADIUS = 12;
/** 지남은 카드 전체 투명도 0.5 (CardStates 보드와 같다) */
export const EXPIRED_OPACITY = 0.5;

export const styles = StyleSheet.create({
  shell: {
    alignSelf: "flex-start",
    width: WIDTH,
    maxWidth: "100%",
    gap: s10,
    paddingTop: s12,
    paddingHorizontal: s16,
    paddingBottom: s14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
    shadowColor: shadow.input.color,
    shadowOffset: { width: shadow.input.offsetX, height: shadow.input.offsetY },
    shadowRadius: shadow.input.blur / 2,
    shadowOpacity: 1,
    elevation: elevation.input,
  },
  head: { flexDirection: "row", alignItems: "center", gap: s6 },
  headLabel: { flexShrink: 1, fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  say: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
  fields: { gap: s6 },
  body: {
    paddingVertical: s10,
    paddingHorizontal: s12,
    borderRadius: PLATE_RADIUS,
    backgroundColor: color.surface,
  },
  bodyText: { fontSize: fontSize.sub, lineHeight: lineHeight.sub2, color: color.ink },
  foot: { fontSize: fontSize.small, color: color.muted },
  result: { flexDirection: "row", alignItems: "center", gap: s6 },
  resultLabel: { fontSize: fontSize.sub2, color: color.muted },
  errorLabel: { flexShrink: 1, fontSize: fontSize.sub2, color: color.danger },
  recipients: { gap: s4 },
  recipientsLabel: { fontSize: fontSize.sub, color: color.muted },
  recipientsBox: { paddingVertical: 2, paddingHorizontal: s12, borderRadius: PLATE_RADIUS, borderWidth: 1, borderColor: color.line },
  recipient: { gap: 1, paddingVertical: 7 },
  recipientDivider: { borderBottomWidth: 1, borderBottomColor: color.line },
  recipientTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: s8 },
  recipientName: { flexShrink: 1, fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink },
  recipientAddress: { fontSize: fontSize.small, color: color.muted },
  unsaid: { flexShrink: 0, fontSize: fontSize.small, fontWeight: weight.semibold, color: color.danger },
  warning: { flexDirection: "row", alignItems: "flex-start", gap: s6 },
  warningLabel: { flexShrink: 1, fontSize: fontSize.sub2, lineHeight: 19, color: color.danger },
  source: { flexDirection: "row", alignItems: "flex-start", gap: s6 },
  sourceLabel: { flexShrink: 1, fontSize: fontSize.small, lineHeight: 17, color: color.muted },
  unknown: { flexDirection: "row", alignItems: "flex-start", gap: s6 },
  unknownLabel: { flexShrink: 1, fontSize: fontSize.sub2, lineHeight: 19, color: color.muted },
  buttons: { flexDirection: "row", gap: s8 },
  slot: { flexGrow: 1, flexBasis: 0 },
});
