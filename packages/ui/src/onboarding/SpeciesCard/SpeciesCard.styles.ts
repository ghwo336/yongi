import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s6, s8, s12, s16 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Pick, Species 보드: 모서리 20, 안쪽 16 / 8 / 12, 그림 76, 이름 15 / 600, 고르면 테두리 2 종 색과 오른쪽 위 체크 원 22 */
export const BADGE = 22;
export const CHECK = 12;

export const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    gap: s6,
    paddingTop: s16,
    paddingHorizontal: s8,
    paddingBottom: s12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.bg,
  },
  cardSelected: { borderWidth: 2 },
  name: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  tag: { fontSize: fontSize.small },
  tagMuted: { color: color.muted },
  tagAccent: { fontWeight: weight.semibold },
  badge: { position: "absolute", top: 10, right: 10, width: BADGE, height: BADGE, borderRadius: BADGE / 2, alignItems: "center", justifyContent: "center" },
});
