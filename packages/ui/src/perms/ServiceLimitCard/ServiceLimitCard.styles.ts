import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s2, s6, s12, s14, s16 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Perms, Paused 보드: 회색 카드 모서리 20, 안쪽 14 / 14 / 16 (흐림은 14), 안 간격 12, 머리 줄 사이 12 */
export const styles = StyleSheet.create({
  card: { gap: s12, paddingTop: s14, paddingHorizontal: s14, paddingBottom: s16, borderRadius: radius.card, backgroundColor: color.surface },
  cardDim: { paddingBottom: s14 },
  head: { flexDirection: "row", alignItems: "center", gap: s12 },
  press: { flexGrow: 1, flexShrink: 1, flexDirection: "row", alignItems: "center", gap: s12 },
  texts: { flexGrow: 1, flexShrink: 1, gap: 1 },
  name: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  nameDim: { color: color.muted },
  until: { fontSize: fontSize.small, color: color.muted },
  body: { gap: s6 },
  /** 시안 Perms: 사용 막대와 메모가 같은 칸 (옆 2) 안에 있다 */
  memo: { paddingHorizontal: s2, fontSize: fontSize.small, color: color.muted },
});
