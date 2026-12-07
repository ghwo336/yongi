import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s10 } from "../../scale";
import { weight } from "../../typography";

/** 시안 ConnectNeeded, ConnectCardStates 보드: 아이콘 상자 36 (surface, 모서리 10, 아이콘 18), 사이 10, 이름 15 / 600, 줄 12 / 17 회색 */
export const BOX = 36;
export const BOX_RADIUS = 10;
export const ICON = 18;
export const LINE_HEIGHT = 17;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s10 },
  box: {
    width: BOX,
    height: BOX,
    borderRadius: BOX_RADIUS,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    backgroundColor: color.surface,
  },
  texts: { flexShrink: 1, minWidth: 0, gap: 1 },
  name: { fontSize: fontSize.body, fontWeight: weight.semibold, color: color.ink },
  line: { fontSize: fontSize.small, lineHeight: LINE_HEIGHT, color: color.muted },
});
