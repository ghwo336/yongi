import { StyleSheet } from "react-native";
import { space } from "../../tokens";

/** 시안 Home 보드: 옆 16, 항목 사이 10, 위아래 14 */
export const styles = StyleSheet.create({
  content: { paddingHorizontal: space.screenChat, paddingVertical: 14 },
  separator: { height: 10 },
});
