import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { s2, s4, s12 } from "../../scale";
import { weight } from "../../typography";

/**
 * 시안 ConnectionSheet 보드: 아이콘 상자 48 (size.iconBoxLg, surface, 모서리 14 radius.iconBoxLg, 아이콘 24),
 * 사이 12, 이름 20 / 700, 계정 13 회색 + 상태 (초록 체크 13 + 600). 이름과 계정 줄 사이 2.
 */
export const BOX = size.iconBoxLg;
export const ICON = 24;
export const CHECK_ICON = 13;
export const CHECK_STROKE = 2.2;
/** 만료는 체크 자리에 알림 아이콘 13 (빨강, 선 2) + "만료" 600 (ConnectPartStates 보드) */
export const ALERT_STROKE = 2;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s12 },
  box: {
    width: BOX,
    height: BOX,
    borderRadius: radius.iconBoxLg,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    backgroundColor: color.surface,
  },
  texts: { flexShrink: 1, minWidth: 0, gap: s2 },
  name: { fontSize: fontSize.meName, fontWeight: weight.bold, color: color.ink },
  sub: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: s4 },
  account: { fontSize: fontSize.sub2, color: color.muted },
  status: { flexDirection: "row", alignItems: "center", gap: 3 },
  statusOn: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.good },
  statusExpired: { fontSize: fontSize.sub2, fontWeight: weight.semibold, color: color.danger },
});
