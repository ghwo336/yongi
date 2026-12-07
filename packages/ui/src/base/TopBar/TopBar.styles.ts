import { StyleSheet } from "react-native";
import { color, fontSize, size } from "../../tokens";
import { weight } from "../../typography";

/** 시안 Verify, Pick 보드: 옆 8, 뒤로 버튼 44 x 44 (아이콘 22), 글 17 / 600, 머리 높이 44 */
export const BACK_ICON_SIZE = 22;

export const styles = StyleSheet.create({
  bar: { minHeight: size.touchMin, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8 },
  back: { width: size.touchMin, height: size.touchMin, alignItems: "center", justifyContent: "center" },
  backDisabled: { opacity: 0.4 },
  title: { flexShrink: 1, flexGrow: 1, fontSize: fontSize.header, fontWeight: weight.semibold, color: color.ink },
  spacer: { flexGrow: 1 },
});
