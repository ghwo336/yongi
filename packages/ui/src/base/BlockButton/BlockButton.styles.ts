import { StyleSheet } from "react-native";
import { color, fontSize, radius, size } from "../../tokens";
import { weight } from "../../typography";

export const HEIGHT = { md: size.blockHeight, sheet: size.blockSheetHeight } as const;
/** 시트 안 버튼은 높이 54, 모서리는 높이의 절반 (시안 Cancel, Grant: 27) */
export const RADIUS = { md: radius.block, sheet: size.blockSheetHeight / 2 } as const;

export const styles = StyleSheet.create({
  base: { alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: color.ink },
  danger: { backgroundColor: color.danger },
  label: { fontSize: fontSize.block, fontWeight: weight.semibold, color: color.bg },
});
