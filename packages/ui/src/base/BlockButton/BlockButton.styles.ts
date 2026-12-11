import { StyleSheet } from "react-native";
import { color, fontSize, shadow, size } from "../../tokens";
import { s4, s6, s10 } from "../../scale";
import { weight } from "../../typography";

/**
 * 높이 54 모두, 모서리는 높이의 절반 27 (DR-66: 보드가 모두 54, DisputeSheet 52는 틀림).
 * size.blockHeight 52와 radius.block 26은 토큰이 아직 옛 값이라 쓰지 않는다 (토큰은 다른 레인 몫, 리드가 고친다).
 */
export const HEIGHT = { md: size.blockSheetHeight, sheet: size.blockSheetHeight } as const;
export const RADIUS = { md: size.blockSheetHeight / 2, sheet: size.blockSheetHeight / 2 } as const;

export const DOT_OPACITY = [0.9, 0.6, 0.3] as const;

/** inverseOutline 테두리: 흰 0.7, 굵기 1.5 (IntroVideoStates 보드). 흰색은 tokens의 bg, 0.7은 opacity로 준다 (PhotoViewer와 같은 방식) */
export const OUTLINE_OPACITY = 0.7;
export const OUTLINE_WIDTH = 1.5;

/** 시안 ComponentStates: 기본 primary는 0 2 10 rgba(30,35,32,.06) 그림자. 비활성은 없음 */
const SHADOW = {
  shadowColor: shadow.input.color,
  shadowOffset: { width: shadow.input.offsetX, height: shadow.input.offsetY },
  shadowRadius: shadow.input.blur / 2,
  shadowOpacity: 1,
} as const;
const NO_SHADOW = { shadowOpacity: 0, elevation: 0 } as const;

export const styles = StyleSheet.create({
  base: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: color.ink, ...SHADOW },
  danger: { backgroundColor: color.danger },
  inverse: { backgroundColor: color.bg },
  inverseOutline: { backgroundColor: "transparent" },
  outline: { ...StyleSheet.absoluteFill, borderWidth: OUTLINE_WIDTH, borderColor: color.bg, opacity: OUTLINE_OPACITY },
  labelInverse: { color: color.ink },
  label: { fontSize: fontSize.block, fontWeight: weight.semibold, color: color.bg },
  /** DR-104: 꺼진 채운 버튼 바탕 #E9EBEE (PillButton과 같다), 흐린 글, 그림자 없음 */
  disabled: { backgroundColor: color.skeleton, ...NO_SHADOW },
  labelDisabled: { color: color.chevron },
  /** 진행 중: 글 0.7 + 점 3개 (7, 사이 4, 글과 사이 10, 투명도 .9 .6 .3) */
  leading: { marginRight: s6, alignItems: "center", justifyContent: "center" },
  labelBusy: { opacity: 0.7 },
  dots: { flexDirection: "row", gap: s4, marginLeft: s10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.bg },
});
