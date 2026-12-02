import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { styles } from "./UsageBar.styles";

export type UsageBarProps = {
  usedLabel: string;
  limitLabel: string;
  ratio: number;
};

/** 사용 막대: 쓴 돈 / 한도 글자와 채움 막대. ratio(0 ~ 1)는 서버가 준 값을 그대로 그린다 (앱이 계산하지 않는다). 100%도 꽃색 그대로. */
export function UsageBar({ usedLabel, limitLabel, ratio }: UsageBarProps) {
  const theme = useYongiTheme();
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  const now = Math.round(clamped * 100);
  return (
    <View
      testID="usage-bar"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${usedLabel}, ${limitLabel}`}
      accessibilityValue={{ min: 0, max: 100, now }}
      style={styles.block}
    >
      <View style={styles.labels}>
        <Text style={styles.used}>{usedLabel}</Text>
        <Text style={styles.limit}>{limitLabel}</Text>
      </View>
      <View style={styles.track}>
        <View testID="usage-fill" style={[styles.fill, { width: `${now}%`, backgroundColor: theme.accent }]} />
      </View>
    </View>
  );
}
