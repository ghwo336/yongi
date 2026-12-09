import type * as React from "react";
import type * as RN from "react-native";

// Reanimated 4는 jest에서 네이티브 모듈(worklets, JSReanimated)이 없어 뜨지 못한다.
// 부품 시험에는 값과 스타일만 필요하므로 쓰는 만큼만 손으로 대신한다 (움직임 자체는 실기기 하네스에서 본다).
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual<typeof RN>("react-native");
  const identity = <T,>(value: T) => value;
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: identity },
    Easing: { inOut: identity, out: identity, ease: 0, bezier: () => 0 },
    // 값을 바꾸면 다시 그려서, 누름 뒤 스타일을 시험에서 읽을 수 있다 (실제 값은 UI 스레드에서 움직인다)
    useSharedValue: <T,>(initial: T) => {
      const react = jest.requireActual<typeof React>("react");
      const [, force] = react.useReducer((n: number) => n + 1, 0);
      const ref = react.useRef<{ value: T } | null>(null);
      if (!ref.current) {
        let current = initial;
        ref.current = {
          get value() {
            return current;
          },
          set value(next: T) {
            if (next !== current) {
              current = next;
              force();
            }
          },
        };
      }
      return ref.current;
    },
    useAnimatedStyle: (factory: () => object) => factory(),
    useReducedMotion: () => false,
    cancelAnimation: () => undefined,
    withDelay: (_delay: number, animation: unknown) => animation,
    withRepeat: (animation: unknown) => animation,
    withSequence: (...animations: unknown[]) => animations[animations.length - 1],
    withSpring: (toValue: unknown) => toValue,
    withTiming: (toValue: unknown) => toValue,
  };
});

// 제스처 핸들러도 네이티브 모듈이 없어 뜨지 못한다. 손짓 자체는 실기기 하네스에서 본다 (PhotoViewer).
jest.mock("react-native-gesture-handler", () => {
  const { View } = jest.requireActual<typeof RN>("react-native");
  const gesture = () => ({});
  return {
    __esModule: true,
    GestureHandlerRootView: View,
    GestureDetector: ({ children }: { children: unknown }) => children,
    usePanGesture: gesture,
    usePinchGesture: gesture,
    useTapGesture: gesture,
    useSimultaneousGestures: gesture,
  };
});
