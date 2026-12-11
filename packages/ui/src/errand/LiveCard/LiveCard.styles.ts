import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s4, s6, s8, s10, s12 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/**
 * 시안 Main, OrderLive, OrderDone, Errands 보드.
 * 껍데기: 모서리 20, 안쪽 6, 사이 6 (끝은 아래 10). 머리: 안쪽 8 / 10 / 4, 사이 10.
 * 상자: 기본 36 (모서리 10), 작게 40 (모서리 12). 이름 15 / 600, 부제 12, 시간 13 / 600 (끝은 13 회색).
 * 작게(내역)의 안쪽 한 줄 메모: 흰 알약 안쪽 10 / 12, 모서리 15, 사이 8.
 */
export const BOX = { normal: 36, compact: 40 } as const;
export const BOX_RADIUS = { normal: 10, compact: radius.iconBox } as const;
export const ICON_IN_BOX = 20;
/** 머리 줄 눌림 덮개의 모서리 (PressStates 보드 "눌리는 곳만 반응": 카드 안쪽 모서리 14) */
export const HEAD_RADIUS = 14;
export const DONE_ICON = 14;
export const DONE_ICON_STROKE = 2;
export const HANDOFF_DOT = 8;
export const TIME_DOT = 6;
/** 시간과 꽃색 점 사이: 기본 3, 작게 4 */
export const TIME_GAP = { normal: 3, compact: 4 } as const;
/** 진행 중 글(statusLabel) 옆 점과의 사이 4 (PeerTalk, DealHandoff, Call 보드) */
export const STATUS_GAP = 4;
/** 안쪽 판 아래 가운데 글자 버튼 (WebSearching 보드): 높이 40, 아이콘 16 + 14 / 600 회색, 사이 6 */
export const ACTION_HEIGHT = 40;
export const ACTION_ICON = 16;

export const styles = StyleSheet.create({
  shell: { alignSelf: "stretch", gap: s6, padding: s6, borderRadius: radius.card, backgroundColor: color.surface },
  shellDone: { paddingBottom: s10 },
  /** DR-95 접힌 끝남: 사이 2 (DevAnswers1209d 보드) */
  shellEnded: { gap: 2 },
  endedLabel: { fontSize: fontSize.small, color: color.muted, fontWeight: weight.regular },
  /** 머리 아래 한 줄 이유: 13 muted, 안쪽 위 2 / 옆 10 / 아래 6, 아이콘과 글 사이 6 */
  endedNote: { flexDirection: "row", alignItems: "center", gap: s6, paddingTop: 2, paddingHorizontal: s10, paddingBottom: s6 },
  endedNoteText: { fontSize: fontSize.sub2, color: color.muted, flexShrink: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: s10, paddingTop: s8, paddingHorizontal: s10, paddingBottom: s4 },
  box: { alignItems: "center", justifyContent: "center", flexShrink: 0, backgroundColor: color.bg },
  texts: { flexGrow: 1, flexShrink: 1, gap: 1 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  /** 종류 꼬리표 + 제목 (DR-110, ErrandsMarket 보드): 사이 6, 제목 한 줄 */
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  titleShrink: { flexShrink: 1 },
  sub: { fontSize: fontSize.small, color: color.muted },
  right: { flexDirection: "row", alignItems: "center" },
  time: { fontSize: fontSize.sub2, fontWeight: weight.semibold, ...tabularNums },
  doneLabel: { fontSize: fontSize.sub2, color: color.muted, fontWeight: weight.regular },
  /** 안쪽 한 줄 메모 글 (Errands 보드: 13 회색). 컨테이너가 글을 넣을 때 쓴다 */
  inlineNoteText: { fontSize: fontSize.sub2, color: color.muted },
  action: { alignSelf: "center", height: ACTION_HEIGHT, flexDirection: "row", alignItems: "center", gap: s6 },
  footerAction: { height: ACTION_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: s4 },
  footerActionEnded: { height: 36 },
  footerActionLabel: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.ink },
  actionLabel: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.muted },
  inlineNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: s8,
    paddingVertical: s10,
    paddingHorizontal: s12,
    borderRadius: radius.cardInner,
    backgroundColor: color.bg,
  },
});
