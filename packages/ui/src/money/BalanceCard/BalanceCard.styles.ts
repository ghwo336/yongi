import { StyleSheet } from "react-native";
import { color, fontSize, radius } from "../../tokens";
import { s6, s8, s10, s20 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 Wallet 보드: 모서리 22, 안쪽 20, 사이 6. 라벨 13, 잔액 32 / 700 (글자 사이 -0.5), 주소 12, 버튼 줄 위 10 사이 8 */
export const styles = StyleSheet.create({
  card: { gap: s6, padding: s20, borderRadius: radius.notice, backgroundColor: color.surface },
  label: { fontSize: fontSize.sub2, color: color.muted },
  amount: { fontSize: fontSize.display32, fontWeight: weight.bold, letterSpacing: -0.5, color: color.ink, ...tabularNums },
  address: { fontSize: fontSize.small, color: color.muted },
  buttons: { flexDirection: "row", gap: s8, marginTop: s10 },
  slot: { flex: 1 },
});
