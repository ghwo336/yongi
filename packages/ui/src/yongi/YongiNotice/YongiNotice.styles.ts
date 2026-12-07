import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s4, s6, s10, s14, s18 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 ErrandsEmpty(빈 상태), Paused, PausedHalf(멈춤) 보드.
 * 빈 상태: 가운데 맞춤, 사이 14, 제목 17 / 600, 설명 14 회색, 버튼은 위 6 더.
 * 멈춤: 테두리 1.5 (ink), 모서리 22, 안쪽 18, 사이 10, 버튼은 위 4 더. 글자 버튼은 위로 6 당긴다.
 */
export const AVATAR = { empty: 80, framed: 72 } as const;

export const styles = StyleSheet.create({
  column: { alignItems: "center", gap: s14 },
  columnFramed: { gap: s10, padding: s18, borderWidth: 1.5, borderColor: color.ink, borderRadius: radius.notice },
  title: { textAlign: "center", fontSize: fontSize.header, fontWeight: weight.semibold, color: color.ink },
  desc: { textAlign: "center", fontSize: fontSize.sub, color: color.muted },
  action: { marginTop: s6 },
  actionFramed: { marginTop: s4 },
  secondary: { marginTop: -6 },
});
