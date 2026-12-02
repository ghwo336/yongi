import type * as RN from "react-native";

// Reanimated 4는 jest에서 네이티브 모듈이 없어 뜨지 못한다 (packages/ui/jest.setup.ts와 같은 대체).
// 화면 시험에는 값과 스타일만 필요하다. 움직임 자체는 실기기에서 본다.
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

// 기기 네트워크 상태는 jest에 없다. netinfo가 주는 목(항상 연결됨)을 쓴다. 끊김 시험은 useOnlineStore를 직접 바꾼다.
jest.mock("@react-native-community/netinfo", () => jest.requireActual("@react-native-community/netinfo/jest/netinfo-mock.js"));
