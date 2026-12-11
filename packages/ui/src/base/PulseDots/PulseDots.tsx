import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { color, motion } from "../../tokens";
import { useYongiTheme } from "../theme";
import { DOT_GAP, styles } from "./PulseDots.styles";

export type PulseDotsProps = {
  size: 4 | 6 | 8;
  count: 1 | 3;
  /** inverse: 흰 점 (검정 바탕 위, 용이 소개 영상 불러오는 중, DR-113) */
  tone: "accent" | "muted" | "ink" | "inverse";
  animate?: boolean;
};

/** 점 하나가 다음 점보다 늦게 시작하는 간격 (시안의 animation-delay 0.2초) */
const STAGGER_MS = 200;

type DotProps = { size: number; background: string; index: number; moving: boolean };

function Dot({ size, background, index, moving }: DotProps) {
  const opacity = useSharedValue<number>(moving ? motion.pulse.from : motion.pulse.reducedMotionOpacity);

  useEffect(() => {
    if (!moving) {
      cancelAnimation(opacity);
      opacity.value = motion.pulse.reducedMotionOpacity;
      return;
    }
    const half = motion.pulse.durationMs / 2;
    const timing = { duration: half, easing: Easing.inOut(Easing.ease) };
    opacity.value = motion.pulse.from;
    opacity.value = withDelay(
      index * STAGGER_MS,
      withRepeat(withSequence(withTiming(motion.pulse.to, timing), withTiming(motion.pulse.from, timing)), -1, false),
    );
    return () => cancelAnimation(opacity);
  }, [moving, index, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      testID="pulse-dot"
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: background }, animatedStyle]}
    />
  );
}

/** 기다림 점. 움직임은 투명도뿐이고, 동작 줄이기 설정이면 멈춘다. 장식이라 접근성에서 숨긴다. */
export function PulseDots({ size, count, tone, animate = true }: PulseDotsProps) {
  const theme = useYongiTheme();
  const reduced = useReducedMotion();
  const background = tone === "accent" ? theme.accent : tone === "ink" ? color.ink : tone === "inverse" ? color.bg : color.muted;
  const moving = animate && !reduced;
  return (
    <View
      testID="pulse-dots"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.row, { gap: DOT_GAP[size] }]}
    >
      {Array.from({ length: count }, (_, index) => (
        <Dot key={index} size={size} background={background} index={index} moving={moving} />
      ))}
    </View>
  );
}
