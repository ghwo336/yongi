import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";
import { s18, s20, s34 } from "../../scale";

/**
 * 시안 Cancel, Grant 보드: 위 모서리 28, 옆 20, 아래 34, 안 간격 18. 보드는 손잡이(높이 5)를 시트 안 첫 줄로 그려서 첫 내용이 위에서 10 + 5 + 18 = 33 아래다.
 * 손잡이는 OS 손잡이(내용 위에 겹쳐 그려진다)라서 그 자리를 안쪽 위 여백이 대신 잡는다 (예전엔 10이라 칩이 손잡이에 붙었다). 34 = 가까운 간격 값.
 */
export const styles = StyleSheet.create({
  sheet: {
    backgroundColor: color.bg,
    borderTopLeftRadius: radius.sheetTop,
    borderTopRightRadius: radius.sheetTop,
    paddingTop: s34,
    paddingHorizontal: s20,
    paddingBottom: s34,
    gap: s18,
  },
});
