import { View } from "react-native";
import { useYongiTheme } from "../theme";
import { DISABLED_OPACITY, styles } from "./Switch.styles";

export type SwitchTrackProps = { value: boolean; disabled?: boolean };

/** 켬/끔 모양만 그린다 (누름은 Switch, SwitchRow가 맡는다). 켬 색은 종 강조색. */
export function SwitchTrack({ value, disabled }: SwitchTrackProps) {
  const theme = useYongiTheme();
  return (
    <View
      testID="switch-track"
      style={[
        styles.track,
        value ? [styles.on, { backgroundColor: theme.accent }] : styles.off,
        disabled ? { opacity: DISABLED_OPACITY } : null,
      ]}
    >
      <View style={styles.knob} />
    </View>
  );
}
