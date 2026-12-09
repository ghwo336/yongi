import { useEffect } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import type { UiIconName } from "../../base/Icon/Icon.paths";
import { PulseDots } from "../../base/PulseDots";
import { FADE_MS, ICON, styles } from "./WorkLine.styles";

export type WorkLineProps = {
  /** 하는 일 목록의 아이콘 (DECISIONS.md 2절). 앱이 kind마다 고른다 */
  icon: UiIconName;
  /** "웹에서 찾는 중". 앱 copy 목록의 글만 (모델이 쓴 글을 넣지 않는다) */
  label: string;
  /** 오래 걸릴 때(8초) 둘째 줄: "시간이 조금 걸리고 있어요. 그만하려면 멈추기를 눌러 주세요." */
  slowLabel?: string;
  /** 답 중간에 일할 때 끝에 작은 점 4 x 3 muted */
  dots?: boolean;
};

/**
 * 용이가 지금 하는 일 한 줄 (DR-90). 나타남과 글이 바뀔 때 150ms 페이드 (동작 줄이기면 바로). 한 글을 최소 0.8초 두는 일은 쓰는 쪽(컨테이너)이 센다.
 * 한 줄은 라이브 영역이 아니라 바뀔 때마다 읽지 않는다 (다녀 보면 읽힌다). 둘째 줄(slowLabel)이 나타날 때 한 번만 읽는다.
 */
export function WorkLine({ icon, label, slowLabel, dots }: WorkLineProps) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      opacity.value = 1;
      return;
    }
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: FADE_MS });
  }, [label, reduced, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  useEffect(() => {
    if (slowLabel !== undefined && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(slowLabel);
  }, [slowLabel]);
  return (
    <Animated.View testID="work-line" style={[styles.wrap, fade]}>
      <View accessible accessibilityLabel={label} style={styles.line}>
        <Icon name={icon} size={ICON} color="muted" />
        <Text style={styles.text}>{label}</Text>
        {dots ? (
          <View style={styles.dots}>
            <PulseDots size={4} count={3} tone="muted" />
          </View>
        ) : null}
      </View>
      {slowLabel !== undefined ? (
        <Text testID="work-line-slow" accessibilityLiveRegion="polite" style={styles.slow}>
          {slowLabel}
        </Text>
      ) : null}
    </Animated.View>
  );
}
