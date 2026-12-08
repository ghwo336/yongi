import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { s6, s8, s12 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 PhotoViewer 보드 (2026-12-08c): 검정 바탕 전체 화면. 위: 안전 영역 위 + 닫기 44 (close 22 흰색), 가운데 15 / 600 흰 숫자.
 * 사진은 화면 폭에 맞춤 (contain). 아래 44 위: 점 6 (지금 흰색, 나머지 흰 0.4), 사이 6, 그 아래 12 사이에 13 흰 0.7 보낸 때.
 * 흰색은 tokens의 bg를 쓰고, 0.4와 0.7은 opacity로 준다.
 */
export const TOP_FALLBACK = 52;
export const CLOSE_ICON = 22;
export const BOTTOM_PAD = 44;
export const DOT = 6;
export const DOT_DIM = 0.4;
export const SENT_AT_OPACITY = 0.7;
export const MAX_SCALE = 3;
export const DOUBLE_TAP_SCALE = 2;
/** 아래로 쓸어 닫는 거리와 속도 */
export const DISMISS_DISTANCE = 120;
export const DISMISS_VELOCITY = 900;
export const ZOOM_MS = 200;

export const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: color.black },
  gesture: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", height: size.touchMin, paddingHorizontal: s8, boxSizing: "content-box" },
  close: { width: size.touchMin, height: size.touchMin, alignItems: "center", justifyContent: "center" },
  counter: { flexGrow: 1, textAlign: "center", fontSize: fontSize.body, fontWeight: weight.semibold, color: color.bg },
  spacer: { width: size.touchMin },
  pager: { flex: 1 },
  page: { flex: 1, alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  bottom: { alignItems: "center", gap: s12, paddingBottom: BOTTOM_PAD },
  dots: { flexDirection: "row", gap: s6 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: color.bg },
  dotDim: { opacity: DOT_DIM },
  sentAt: { fontSize: fontSize.sub2, color: color.bg, opacity: SENT_AT_OPACITY },
});
