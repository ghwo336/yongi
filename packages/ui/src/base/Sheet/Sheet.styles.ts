import { StyleSheet } from "react-native";
import { color, radius } from "../../tokens";
import { s16, s18, s20, s34 } from "../../scale";

/**
 * 시안 Cancel, Grant 보드: 위 모서리 28, 옆 20, 안 간격 18. 아래는 안전 영역 하나 (Sheet.tsx, DR-82). 보드는 손잡이(높이 5)를 시트 안 첫 줄로 그려서 첫 내용이 위에서 10 + 5 + 18 = 33 아래다.
 * 손잡이는 OS 손잡이(내용 위에 겹쳐 그려진다)라서 그 자리를 안쪽 위 여백이 대신 잡는다 (예전엔 10이라 칩이 손잡이에 붙었다). 34 = 가까운 간격 값.
 */
/** 안전 영역이 0인 기기의 아래 여백 (DR-82) */
export const SHEET_NO_INSET_BOTTOM = s16;

export const styles = StyleSheet.create({
  sheet: {
    backgroundColor: color.bg,
    borderTopLeftRadius: radius.sheetTop,
    borderTopRightRadius: radius.sheetTop,
    paddingTop: s34,
    paddingHorizontal: s20,
    gap: s18,
  },
});
