import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";

/** 시안 Cancel, Grant 보드: 위 모서리 28, 안쪽 위 10, 옆 20, 아래 34, 안 간격 18. 손잡이는 OS 손잡이를 쓴다. */
export const styles = StyleSheet.create({
  sheet: {
    backgroundColor: color.bg,
    borderTopLeftRadius: radius.sheetTop,
    borderTopRightRadius: radius.sheetTop,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 34,
    gap: 18,
  },
});
