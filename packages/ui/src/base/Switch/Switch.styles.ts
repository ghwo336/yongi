import { StyleSheet } from "react-native";
import { color } from "../../tokens";

/** 시안 Alerts 보드: 52 x 32, 안쪽 여백 3, 손잡이 26. 비활성은 투명도 0.4 (AlertsOff 보드) */
export const DISABLED_OPACITY = 0.4;

export const styles = StyleSheet.create({
  track: { width: 52, height: 32, borderRadius: 16, padding: 3, flexDirection: "row", flexShrink: 0 },
  off: { backgroundColor: color.switchOff, justifyContent: "flex-start" },
  on: { justifyContent: "flex-end" },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: color.bg },
});
