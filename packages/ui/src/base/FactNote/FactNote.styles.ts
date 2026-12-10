import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";

/** 글 12는 아이콘 13, 글 13은 아이콘 16 (Confirm, Cancel 보드) */
export const ICON_SIZE = { 12: 13, 13: 16 } as const;
export const GAP = { 12: 6, 13: 8 } as const;
/** 여러 줄 (Wallet 보드): 아이콘 14, 사이 8, 줄 높이 18 */
export const MULTI_ICON = 14;
export const MULTI_GAP = 8;
export const MULTI_LINE = 18;
/** 줄바꿈하는 짧은 안내 (DevAnswers1210 건네기 전 받았어): 아이콘 13, 사이 6, 줄 높이 17, 아이콘은 첫 줄 맨 위에 맞춘다 */
export const WRAP_LINE = 17;
export const FONT = { 12: fontSize.small, 13: fontSize.sub2 } as const;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  rowCenter: { justifyContent: "center" },
  textCenter: { textAlign: "center" },
  rowMulti: { alignItems: "flex-start" },
  /** 아이콘 14를 줄 높이 18 안에 가운데 두어 첫 줄과 맞춘다 */
  rowWrap: { alignItems: "flex-start" },
  iconWrapFirstLine: { height: WRAP_LINE, justifyContent: "center" },
  wrapText: { lineHeight: WRAP_LINE },
  iconFirstLine: { height: MULTI_LINE, justifyContent: "center" },
  multiText: { lineHeight: MULTI_LINE },
  text: { flexShrink: 1 },
  muted: { color: color.muted },
  ink: { color: color.ink },
});
