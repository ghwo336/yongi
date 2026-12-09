import { Easing, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { motion, opacity } from "../tokens";

/** CSS ease-out. 누름 시간은 motion.press (누를 때 100ms, 뗄 때 150ms), DR-91 */
const EASE_OUT = Easing.bezier(0, 0, 0.58, 1);

export type PressProgress = {
  /** 0 = 놓음, 1 = 누름 */
  progress: { value: number };
  reduced: boolean;
  pressIn: () => void;
  pressOut: () => void;
};

/**
 * 누름 진행(0 ~ 1) 하나와 누르고 뗄 때 움직이는 방법. PressableScale과 PressableRow가 같이 쓴다.
 * instantIn이면 누를 때 바로 켠다 (목록 줄 덮개: 바로 켜고 150ms로 끈다).
 * held는 하네스 전용: 눌린 모양으로 시작한다 (스토리에서 눌린 모양을 붙들어 둔다).
 */
export function usePressProgress(instantIn: boolean, held = false): PressProgress {
  const progress = useSharedValue(held ? 1 : 0);
  const reduced = useReducedMotion();
  return {
    progress,
    reduced,
    pressIn: () => {
      progress.value = instantIn ? 1 : withTiming(1, { duration: motion.press.inMs, easing: EASE_OUT });
    },
    pressOut: () => {
      progress.value = withTiming(0, { duration: motion.press.outMs, easing: EASE_OUT });
    },
  };
}

/** 버튼과 눌리는 카드: 크기 0.97. 동작 줄이기면 크기 변화 없이 투명도 0.6 */
export function scalePressStyle(progress: number, reduced: boolean) {
  "worklet";
  if (reduced) return { opacity: 1 - (1 - opacity.pressed) * progress };
  return { transform: [{ scale: 1 - (1 - motion.press.scale) * progress }] };
}

/** 목록 줄 덮개의 투명도 (덮개 색은 color.pressOverlay) */
export function rowOverlayOpacity(progress: number) {
  "worklet";
  return progress;
}

/** 목록 줄 본체. 동작 줄이기면 덮개 대신 투명도 0.6 */
export function rowPressStyle(progress: number, reduced: boolean) {
  "worklet";
  return reduced ? { opacity: 1 - (1 - opacity.pressed) * progress } : {};
}
