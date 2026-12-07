import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s10, s12 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 Wallet 보드: 위아래 10, 이름 15, 시간 12 (사이 1), 금액 15 / 600 */
export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: s12, paddingVertical: s10 },
  texts: { flexShrink: 1, gap: 1 },
  title: { fontSize: fontSize.body, color: color.ink },
  at: { fontSize: fontSize.small, color: color.muted },
  amount: { fontSize: fontSize.body, fontWeight: weight.semibold, ...tabularNums },
  in: { color: color.good },
  out: { color: color.ink },
});
