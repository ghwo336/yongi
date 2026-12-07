import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4, s8 } from "../../scale";
import { weight } from "../../typography";

/** 시안 Me 보드: 가운데 맞춤, 사이 8, 이름 20 / 700 (위 4 더), 한 줄 13 muted */
export const styles = StyleSheet.create({
  column: { alignItems: "center", gap: s8 },
  name: { marginTop: s4, fontSize: fontSize.meName, fontWeight: weight.bold, color: color.ink },
  line: { fontSize: fontSize.sub2, color: color.muted },
});
