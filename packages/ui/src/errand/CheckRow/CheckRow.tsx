import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Text } from "../../Text";
import { color } from "../../tokens";
import { PulseDots } from "../../base/PulseDots";
import { useYongiTheme } from "../../base/theme";
import { LEAD, PASS_CHECK_STROKE, styles } from "./CheckRow.styles";

export type CheckRowProps = {
  state: "pass" | "wait" | "todo";
  text: string;
  a11yPrefix: string;
};

/** 확인 한 줄 상자. 통과(꽃색 체크 원), 기다림(점선 테두리와 회색 점 셋), 아직(상자 없이 빈 원). 읽을 때 a11yPrefix가 앞에 붙는다. */
export function CheckRow({ state, text, a11yPrefix }: CheckRowProps) {
  const theme = useYongiTheme();
  return (
    <View
      testID="check-row"
      accessible
      accessibilityLabel={`${a11yPrefix}, ${text}`}
      style={[styles.row, state === "pass" ? styles.pass : state === "wait" ? styles.wait : null]}
    >
      <View style={styles.lead} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {state === "pass" ? (
          <Svg testID="check-row-pass" width={LEAD} height={LEAD} viewBox="0 0 16 16">
            <Circle cx={8} cy={8} r={8} fill={theme.accent} />
            <Path
              d="M4.6 8.2 7 10.5l4.4-4.6"
              fill="none"
              stroke={color.bg}
              strokeWidth={PASS_CHECK_STROKE}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        ) : state === "wait" ? (
          <PulseDots size={4} count={3} tone="muted" />
        ) : (
          <View testID="check-row-todo" style={styles.ring} />
        )}
      </View>
      <Text style={[styles.text, state === "pass" ? styles.textOn : styles.textOff]}>{text}</Text>
    </View>
  );
}
