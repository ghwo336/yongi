import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4, s8 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 Receipt, RefundReceipt 보드: 가운데 맞춤, 사이 8, 위 8 아래 4. 원 52 (연한 꽃색), 방패 26 선 2, 라벨 14, 금액 30 / 700 (글자 사이 -0.5), 설명 14 */
export const DISC = 52;
export const SHIELD = 26;
export const SHIELD_STROKE = 2;

export const styles = StyleSheet.create({
  column: { alignItems: "center", gap: s8, paddingTop: s8, paddingBottom: s4 },
  disc: { width: DISC, height: DISC, borderRadius: DISC / 2, alignItems: "center", justifyContent: "center" },
  label: { fontSize: fontSize.sub, color: color.muted },
  amount: { fontSize: fontSize.display30, fontWeight: weight.bold, letterSpacing: -0.5, color: color.ink, ...tabularNums },
  amountRefund: { color: color.good },
  sub: { fontSize: fontSize.sub, color: color.ink },
});
