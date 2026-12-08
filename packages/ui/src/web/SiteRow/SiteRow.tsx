import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Text } from "../../Text";
import { color } from "../../tokens";
import { PulseDots } from "../../base/PulseDots";
import { useYongiTheme } from "../../base/theme";
import { CHECK_STROKE, LEAD, styles } from "./SiteRow.styles";

export type SiteRowProps = {
  state: "seen" | "reading";
  /** "letskorail.com 봤어요", "srail.kr 보는 중" (글은 앱 copy가 host로 만든다) */
  label: string;
  /** 점 깜빡임 끄기 (하네스의 동작 줄이기 장면용. 기본은 켜짐이고, 기기 설정이 동작 줄이기면 부품이 알아서 멈춘다) */
  animate?: boolean;
};

/** 웹 찾기 진행 카드 안 사이트 한 줄. 본 것은 회색 바탕과 꽃색 체크 원, 보는 중은 점선 테두리와 회색 점 셋. 글은 한 줄, 길면 말줄임. */
export function SiteRow({ state, label, animate = true }: SiteRowProps) {
  const theme = useYongiTheme();
  const seen = state === "seen";
  return (
    <View testID="site-row" accessible accessibilityLabel={label} style={[styles.row, seen ? styles.seen : styles.reading]}>
      <View style={styles.lead} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {seen ? (
          <Svg testID="site-row-seen" width={LEAD} height={LEAD} viewBox="0 0 16 16">
            <Circle cx={8} cy={8} r={8} fill={theme.accent} />
            <Path d="M4.6 8.2 7 10.5l4.4-4.6" fill="none" stroke={color.bg} strokeWidth={CHECK_STROKE} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        ) : (
          <PulseDots size={4} count={3} tone="muted" animate={animate} />
        )}
      </View>
      <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.text, seen ? styles.textSeen : styles.textReading]}>
        {label}
      </Text>
    </View>
  );
}
