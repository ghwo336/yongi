import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { styles } from "./HoldMeter.styles";

export type HoldMeterProps = {
  label: string;
  left: string;
  progress: number;
};

/** 작은 이름 줄, 큰 남은 날 글, 진행 막대(내 종 색). 남은 날 글은 쓰는 쪽이 만든다. 움직임 없이 값만 바뀐다. */
export function HoldMeter({ label, left, progress }: HoldMeterProps) {
  const theme = useYongiTheme();
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const now = Math.round(clamped * 100);
  return (
    <View
      testID="hold-meter"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${label}, ${left}`}
      accessibilityValue={{ min: 0, max: 100, now }}
      style={styles.block}
    >
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.left}>{left}</Text>
      <View style={styles.track}>
        <View testID="hold-fill" style={[styles.fill, { width: `${now}%`, backgroundColor: theme.accent }]} />
      </View>
    </View>
  );
}
