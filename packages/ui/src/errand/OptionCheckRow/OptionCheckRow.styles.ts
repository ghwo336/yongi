import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

/** 시안 OrderDetail 보드: 줄 안쪽 위아래 12, 사이 12, 체크 상자 22 (모서리 7), 켜면 꽃색 바탕과 흰 체크 14 (선 2.4), 끄면 테두리 1.6 switchOff. 이름 15, 값 14 / 600 muted, 줄 사이 line 1 */
export const BOX = 22;
export const CHECK = 14;
export const CHECK_STROKE = 2.4;
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: color.line },
  box: { width: BOX, height: BOX, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  boxOff: { borderWidth: 1.6, borderColor: color.switchOff },
  boxSoldOut: { borderWidth: 1.6, borderColor: color.chevron },
  label: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, color: color.ink },
  price: { fontSize: fontSize.small + 1, fontWeight: weight.semibold, color: color.muted },
  soldOutText: { color: color.chevron },
});
