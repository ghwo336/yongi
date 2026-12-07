import { StyleSheet } from "react-native";
import { color, elevation, opacity, size } from "../../tokens";

/** 시안 Alerts 보드: 52 x 32, 안쪽 여백 3, 손잡이 26. 비활성은 투명도 0.4 (AlertsOff 보드) */
export const DISABLED_OPACITY = opacity.switchOff;

export const styles = StyleSheet.create({
  track: { width: size.switch[0], height: size.switch[1], borderRadius: 16, padding: 3, flexDirection: "row", flexShrink: 0 },
  off: { backgroundColor: color.switchOff, justifyContent: "flex-start" },
  on: { justifyContent: "flex-end" },
  knob: {
    width: size.switchHandle,
    height: size.switchHandle,
    borderRadius: 13,
    backgroundColor: color.bg,
    /** 시안 ComponentStates: 0 1 3 rgba(0,0,0,.2) */
    shadowColor: "black",
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 1.5,
    shadowOpacity: 0.2,
    elevation: elevation.input,
  },
});
