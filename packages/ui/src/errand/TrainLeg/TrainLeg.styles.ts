import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s2 } from "../../scale";
import { tabularNums, weight } from "../../typography";

/** 시안 TrainPick(md, 시각 20), TrainTicket(lg, 시각 22) 보드: 역 13 muted, 가운데 열차 종류 12 muted와 열차 아이콘 18 */
export const TIME_SIZE = { md: 20, lg: fontSize.title3 } as const;

export const styles = StyleSheet.create({
  row: { flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  end: { alignItems: "flex-end" },
  middle: { alignItems: "center", gap: s2 },
  time: { fontWeight: weight.bold, color: color.ink, ...tabularNums },
  station: { fontSize: fontSize.sub2, color: color.muted },
  type: { fontSize: fontSize.small, color: color.muted },
});
