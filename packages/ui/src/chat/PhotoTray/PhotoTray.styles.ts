import { StyleSheet } from "react-native";
import { color, fontSize } from "../../tokens";
import { s4, s10, s14 } from "../../scale";

/**
 * 시안 PhotoTray, PhotoTrayUploading, PhotoStates 보드 (2026-12-08c): 안쪽 위 14, 옆 14, 아래 4. 칸 사이 10.
 * 알림 한 줄 12 / 17 danger, 왼쪽 14. 최대 4장 = 64 x 4 + 10 x 3 = 286이라 입력창 안 폭 안에 들어간다.
 */
export const NOTE_LINE_HEIGHT = 17;

export const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: s10, paddingTop: s14, paddingHorizontal: s14, paddingBottom: s4 },
  note: { paddingHorizontal: s14, fontSize: fontSize.small, lineHeight: NOTE_LINE_HEIGHT, color: color.danger },
});
