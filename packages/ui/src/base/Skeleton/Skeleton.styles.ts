import { StyleSheet } from "react-native";
import { color } from "../../tokens";

/** 기본 모서리는 최종 부품 값 6 (SkeletonStates 보드). 색은 color.skeleton, 움직임은 motion.skeleton */
export const DEFAULT_RADIUS = 6;

export const styles = StyleSheet.create({
  block: { backgroundColor: color.skeleton },
});
