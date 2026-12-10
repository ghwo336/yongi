import { StyleSheet } from "react-native";
import { color, fontSize, lineHeight, radius, size } from "../../tokens";
import { weight } from "../../typography";
import { s2, s6, s8, s12, s14 } from "../../scale";

/**
 * 시안 AskSellerQuote 보드와 DevAnswers1209f 첫 타일 (DR-102): 흰 바탕, 선 테두리 1, 모서리 20, 안쪽 12 14, 안 간격 8, 너비 300.
 * 머리 줄: 상대 얼굴 20 + 사이 6 + 글 12 muted. 본문: 왼쪽 막대 3 (모서리 2, line 색) + 사이 8 + 글 15 / 22.
 * 아래 "답하기": 알약 36 ink (왼쪽 정렬, 안쪽 0 14, reply 아이콘 16 + 사이 6 + 글 14 / 600 흰색). 답함이면 그 자리가 check(13, good) + 글 12 muted (사이 6), 닫힘이면 clock(13, muted) + 같은 글 (DR-105).
 */
export const WIDTH = 300;
export const FACE = 20;
export const BAR_WIDTH = 3;
export const BAR_RADIUS = 2;
export const ICON = 16;
/** 답함 체크: 크기 13, good 색, 선 2.2 (시안, LiveCard의 끝난 줄 체크와 같다) */
export const ANSWERED_ICON = 13;
export const ANSWERED_STROKE = 2.2;
/** 닫힘 시계: 크기 13(답함 체크와 같다), muted 색, 선 1.8 (DevAnswers1210 첫 타일) */
export const CLOSED_STROKE = 1.8;
/** 글은 이 길이(코드 포인트)까지만 그린다 (서버가 이미 자르고, 한 번 더 지킨다) */
export const TEXT_MAX = 300;
/** 누름 영역 44: 보이는 높이 36 + 위아래 4 */
export const REPLY_HIT_SLOP = (size.touchMin - size.pillSm) / 2;

export const styles = StyleSheet.create({
  card: {
    alignSelf: "flex-start",
    width: WIDTH,
    maxWidth: "100%",
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.card,
    backgroundColor: color.bg,
    paddingVertical: s12,
    paddingHorizontal: s14,
    gap: s8,
  },
  quote: { gap: s8 },
  head: { flexDirection: "row", alignItems: "center", gap: s6 },
  headText: { flexShrink: 1, fontSize: fontSize.small, lineHeight: lineHeight.tight, color: color.muted },
  body: { flexDirection: "row", gap: s8 },
  bar: { width: BAR_WIDTH, borderRadius: BAR_RADIUS, backgroundColor: color.line },
  text: { flexShrink: 1, fontSize: fontSize.body, lineHeight: lineHeight.body, color: color.ink },
  reply: {
    alignSelf: "flex-start",
    height: size.pillSm,
    borderRadius: size.pillSm / 2,
    paddingHorizontal: s14,
    backgroundColor: color.ink,
    flexDirection: "row",
    alignItems: "center",
    gap: s6,
  },
  replyText: { fontSize: fontSize.sub, fontWeight: weight.semibold, color: color.bg },
  answered: { flexDirection: "row", alignItems: "center", gap: s6, paddingVertical: s2 },
  answeredText: { flexShrink: 1, fontSize: fontSize.small, lineHeight: lineHeight.tight, color: color.muted },
});
