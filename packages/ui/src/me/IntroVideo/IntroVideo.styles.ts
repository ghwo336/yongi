import { StyleSheet } from "react-native";
import { color, fontSize, motion, size } from "../../tokens";
import { s8, s10, s14, s16, s20, s24 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/**
 * 시안 IntroVideoPlayer, IntroVideoStates 보드 (2026-12-11, DR-113). 검정 바탕 전체 화면, 영상은 contain.
 * 위: 안전 영역 + 10, 좌우 16, 닫기와 소리 원 44 (바탕 ink 0.45, 흰 아이콘 20).
 * 아래: 안전 영역 + 20, 좌우 20, 진행 막대 4 (흰 0.35 위 흰 채움, 손잡이 14), 사이 8, 시간 12 흰 고정폭.
 * 멈춤: 가운데 재생 원 72 (바탕 ink 0.55, 흰 play 30). 끝: 검정 0.55 막 + BlockButton 54 둘 (좌우 24, 사이 10).
 * 실패: alert 28 + 16/600 + 13 흰 0.75 + 흰 알약 "다시 시도", 사이 14. 불러오는 중: 흰 PulseDots 8 (300ms 뒤).
 * 흰색은 tokens의 bg, 반투명은 바탕 층의 opacity로 준다 (PhotoViewer와 같은 방식, 색 토큰에 반투명 흰색과 ink 0.45가 없다).
 */
export const TOP_GAP = 10;
export const BOTTOM_GAP = s20;
/** 끝 버튼 묶음의 아래 (보드 70 = 진행 막대 아래 34보다 36 위. 진행 막대 자리 "안전 영역 + 20"에 같은 차이를 더한다) */
export const ENDED_BOTTOM_GAP = BOTTOM_GAP + 36;
export const CONTROL = size.touchMin;
export const CONTROL_ICON = 20;
export const CONTROL_DIM = 0.45;
export const CENTER_PLAY = 72;
export const CENTER_PLAY_ICON = 30;
export const CENTER_DIM = 0.55;
export const ENDED_DIM = 0.55;
export const TRACK = 4;
export const TRACK_DIM = 0.35;
export const KNOB = 14;
export const SUB_OPACITY = 0.75;
export const FAILED_ICON = 28;
/** 손을 안 대면 3초 뒤 150ms로 사라진다 */
export const HIDE_AFTER_MS = 3000;
export const FADE_MS = 150;
/** 불러오는 중 점은 300ms 넘으면 (Skeleton과 같은 늦춤) */
export const LOADING_DELAY_MS = motion.skeleton.delayMs;
/** 막대를 끄는 손이 4짜리 막대를 잡을 수 있게 위아래로 넓힌다 (터치 44) */
export const TRACK_HIT_SLOP = (size.touchMin - TRACK) / 2;
/** 화면 읽기의 막대 조절 한 번 */
export const A11Y_STEP_SEC = 5;

const fill = StyleSheet.absoluteFill;

export const styles = StyleSheet.create({
  root: { ...fill, backgroundColor: color.black },
  video: { ...fill },
  tap: { ...fill },
  endedDim: { ...fill, backgroundColor: color.black, opacity: ENDED_DIM },
  top: { position: "absolute", left: s16, right: s16, flexDirection: "row", justifyContent: "space-between" },
  control: { width: CONTROL, height: CONTROL, borderRadius: CONTROL / 2, alignItems: "center", justifyContent: "center" },
  controlDim: { ...fill, borderRadius: CONTROL / 2, backgroundColor: color.ink, opacity: CONTROL_DIM },
  center: { ...fill, alignItems: "center", justifyContent: "center" },
  centerPlay: { width: CENTER_PLAY, height: CENTER_PLAY, borderRadius: CENTER_PLAY / 2, alignItems: "center", justifyContent: "center" },
  centerPlayDim: { ...fill, borderRadius: CENTER_PLAY / 2, backgroundColor: color.ink, opacity: CENTER_DIM },
  bottom: { position: "absolute", left: s20, right: s20, gap: s8 },
  track: { height: TRACK, borderRadius: TRACK / 2, justifyContent: "center" },
  trackDim: { ...fill, borderRadius: TRACK / 2, backgroundColor: color.bg, opacity: TRACK_DIM },
  trackFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: TRACK / 2, backgroundColor: color.bg },
  knob: { position: "absolute", width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.bg, top: (TRACK - KNOB) / 2 },
  time: { fontSize: fontSize.small, color: color.bg, ...tabularNums },
  ended: { position: "absolute", left: s24, right: s24, gap: s10 },
  failed: { position: "absolute", left: s24, right: s24, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: s14 },
  failedTitle: { fontSize: fontSize.block, fontWeight: weight.semibold, color: color.bg, textAlign: "center" },
  failedSub: { fontSize: fontSize.sub2, color: color.bg, opacity: SUB_OPACITY, textAlign: "center" },
});
