import { useEffect } from "react";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { motion } from "../../tokens";
import { DEFAULT_RADIUS, styles } from "./Skeleton.styles";

export type SkeletonProps = {
  width: number | `${number}%`;
  height: number;
  /** 최종 부품 값 (기본 6) */
  radius?: number;
  /** 기본 true. false면 멈춘 모양 (하네스) */
  animate?: boolean;
};

/**
 * 불러오는 동안 최종 모양 자리를 잡는 회색 덩어리 하나 (DR-91). 투명도 0.5 와 1 사이를 1.2초에 한 번 오간다 (반짝임 없음).
 * 동작 줄이기면 0.6로 멈춘다. 장식이라 접근성에서 숨기고, 읽기는 감싼 목록 자리가 한 번 맡는다.
 */
export function Skeleton({ width, height, radius = DEFAULT_RADIUS, animate = true }: SkeletonProps) {
  const reduced = useReducedMotion();
  const moving = animate && !reduced;
  const level = useSharedValue<number>(moving ? motion.skeleton.from : motion.skeleton.reducedMotionOpacity);

  useEffect(() => {
    if (!moving) {
      cancelAnimation(level);
      level.value = motion.skeleton.reducedMotionOpacity;
      return;
    }
    const half = motion.skeleton.durationMs / 2;
    const timing = { duration: half, easing: Easing.inOut(Easing.ease) };
    level.value = motion.skeleton.from;
    level.value = withRepeat(withSequence(withTiming(motion.skeleton.to, timing), withTiming(motion.skeleton.from, timing)), -1, false);
    return () => cancelAnimation(level);
  }, [moving, level]);

  const animated = useAnimatedStyle(() => ({ opacity: level.value }));
  return (
    <Animated.View
      testID="skeleton"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.block, { width, height, borderRadius: radius }, animated]}
    />
  );
}
