import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s6 } from "../../scale";

/**
 * 시안 ChatStopped, ChatSendFailed 보드 (DR-90): 내 말풍선 바로 아래 오른쪽, 위 말풍선과 사이 6 (목록 간격 16에서 -10), 안쪽 0 6.
 * stopped: 글 12 / 17 muted. failed: 경고 아이콘 14 danger + 글 12 danger + 사이 6 + 글자 버튼 12 / 600 ink (밑줄 없음, 보이는 높이 28, 누름 44).
 */
export const ICON = 14;
export const MARGIN_TOP = -10;
export const RETRY_MIN_HEIGHT = 28;
/** 누름 영역 44: 보이는 높이 28 + 위아래 8 */
export const RETRY_HIT_SLOP = (44 - RETRY_MIN_HEIGHT) / 2;

/**
 * fix (DR-94, DevAnswers1209 보드): 이유 줄(아이콘 14 + 글 12 danger, 사이 6) 아래 6에 "고쳐 쓰기" 줄 (12 / 17, 600 ink). 두 줄 모두 오른쪽 붙임, 안쪽 0 6.
 * 보이는 높이는 글 줄 17이라 누름 영역 44는 위아래 13.5씩 (오른쪽 왼쪽 12).
 */
export const FIX_HEIGHT = 17;
export const FIX_GAP = 6;
export const FIX_HIT_SLOP = { top: (44 - FIX_HEIGHT) / 2, bottom: (44 - FIX_HEIGHT) / 2, left: 12, right: 12 };

export const styles = StyleSheet.create({
  wrap: { alignSelf: "flex-end", marginTop: MARGIN_TOP, flexDirection: "row", alignItems: "center", gap: s6, paddingHorizontal: s6 },
  stopped: { fontSize: fontSize.small, lineHeight: 17, color: color.muted },
  failed: { fontSize: fontSize.small, lineHeight: 17, color: color.danger },
  fixWrap: { alignSelf: "flex-end", marginTop: MARGIN_TOP, alignItems: "flex-end", gap: FIX_GAP, paddingHorizontal: s6 },
  fixReason: { flexDirection: "row", alignItems: "center", gap: s6 },
  fix: { height: FIX_HEIGHT, justifyContent: "center" },
  retry: { minHeight: RETRY_MIN_HEIGHT, justifyContent: "center" },
  retryText: { fontSize: fontSize.small, lineHeight: 17, fontWeight: "600", color: color.ink },
});
