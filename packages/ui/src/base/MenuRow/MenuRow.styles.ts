import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s12 } from "../../scale";

/** 높이 56 (DR-66, MeNew 보드). size.menuRow 50은 토큰이 아직 옛 값이라 쓰지 않는다 (리드가 토큰을 고친다) */
export const MENU_ROW_HEIGHT = 56;

export const styles = StyleSheet.create({
  row: { minHeight: MENU_ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: s12 },
  label: { flexGrow: 1, flexShrink: 1, fontSize: fontSize.body, color: color.ink },
  labelDanger: { color: color.danger },
  value: { fontSize: fontSize.sub, color: color.muted },
});
