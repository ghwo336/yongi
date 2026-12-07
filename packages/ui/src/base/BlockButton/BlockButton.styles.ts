import { StyleSheet } from "react-native";
import { color, fontSize, opacity, radius, shadow, size } from "../../tokens";
import { s4, s10 } from "../../scale";
import { weight } from "../../typography";

export const HEIGHT = { md: size.blockHeight, sheet: size.blockSheetHeight } as const;
/** 시트 안 버튼은 높이 54, 모서리는 높이의 절반 (시안 Cancel, Grant: 27) */
export const RADIUS = { md: radius.block, sheet: size.blockSheetHeight / 2 } as const;

export const DOT_OPACITY = [0.9, 0.6, 0.3] as const;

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
  label: { fontSize: fontSize.block, fontWeight: weight.semibold, color: color.bg },
  /** 시안 ComponentStates: 비활성은 회색 바탕 + 흐린 글, 그림자 없음 */
  disabled: { backgroundColor: color.surface, ...NO_SHADOW },
  labelDisabled: { color: color.chevron },
  /** 누름은 전체 투명도 0.6 */
  pressed: { opacity: opacity.pressed },
  /** 진행 중: 글 0.7 + 점 3개 (7, 사이 4, 글과 사이 10, 투명도 .9 .6 .3) */
  labelBusy: { opacity: 0.7 },
  dots: { flexDirection: "row", gap: s4, marginLeft: s10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.bg },
});
