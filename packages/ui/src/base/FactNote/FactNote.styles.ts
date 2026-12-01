import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";

/** 글 12는 아이콘 13, 글 13은 아이콘 16 (Confirm, Cancel 보드) */
export const ICON_SIZE = { 12: 13, 13: 16 } as const;
export const GAP = { 12: 6, 13: 8 } as const;
export const FONT = { 12: fontSize.small, 13: fontSize.sub2 } as const;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  text: { flexShrink: 1 },
  muted: { color: color.muted },
  ink: { color: color.ink },
});
