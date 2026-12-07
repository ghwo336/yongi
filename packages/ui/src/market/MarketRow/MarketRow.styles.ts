import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s2, s10, s12 } from "../../scale";
import { weight } from "../../typography";

/** 시안 MyMarket 보드: 사진 56 모서리 12 (문서는 14), 제목 15 / 600, 부제 13 (문서는 12) muted, 위아래 10, 사이 12. 누름은 투명도 0.6 (문서) */
export const PHOTO = 56;
export const PRESSED_OPACITY = 0.6;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s12, paddingVertical: s10 },
  photo: { width: PHOTO, height: PHOTO, borderRadius: radius.iconBox, backgroundColor: color.surface, overflow: "hidden", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  image: { width: PHOTO, height: PHOTO },
  texts: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: s2 },
  title: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  sub: { fontSize: fontSize.sub2, color: color.muted },
  /** 시안 MyMarket: 상태 글 13 / 600 (내역 행의 12와 다르다) */
  status: { flexShrink: 0, fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.muted },
  statusDanger: { color: color.danger },
});
