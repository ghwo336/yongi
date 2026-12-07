import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";
import { s10, s18, s20, s34 } from "../../scale";

/** 시안 Cancel, Grant 보드: 위 모서리 28, 안쪽 위 10, 옆 20, 아래 34, 안 간격 18. 손잡이는 OS 손잡이를 쓴다. */
export const styles = StyleSheet.create({
  sheet: {
    backgroundColor: color.bg,
    borderTopLeftRadius: radius.sheetTop,
    borderTopRightRadius: radius.sheetTop,
    paddingTop: s10,
    paddingHorizontal: s20,
    paddingBottom: s34,
    gap: s18,
  },
});
