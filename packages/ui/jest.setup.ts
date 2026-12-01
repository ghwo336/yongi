import type * as RN from "react-native";

// Reanimated 4는 jest에서 네이티브 모듈(worklets, JSReanimated)이 없어 뜨지 못한다.
// 부품 시험에는 값과 스타일만 필요하므로 쓰는 만큼만 손으로 대신한다 (움직임 자체는 실기기 하네스에서 본다).
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual<typeof RN>("react-native");
  const identity = <T,>(value: T) => value;
  return {
    __esModule: true,
    default: { View },
    Easing: { inOut: identity, ease: 0 },
    useSharedValue: <T,>(initial: T) => ({ value: initial }),
    useAnimatedStyle: (factory: () => object) => factory(),
    useReducedMotion: () => false,
    cancelAnimation: () => undefined,
    withDelay: (_delay: number, animation: unknown) => animation,
    withRepeat: (animation: unknown) => animation,
    withSequence: (...animations: unknown[]) => animations[animations.length - 1],
    withTiming: (toValue: unknown) => toValue,
  };
});
