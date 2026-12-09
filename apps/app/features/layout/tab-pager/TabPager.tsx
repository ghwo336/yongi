import { color } from "@yongi/ui";
import { useSegments } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, TextInput, useWindowDimensions } from "react-native";
import { GestureDetector, GestureStateManager, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { PagerContext } from "./pager-context";
import type { Pager } from "./pager-context";
import { decideActivation, dragPosition, isTabSwipeDisabled, releaseTarget, settleDuration, startsInScreenEdge } from "./tab-swipe";
import type { TabSwipeFlags } from "./tab-swipe";

const INITIAL_FLAGS: TabSwipeFlags = { keyboardOpen: false, inputFocused: false, overlayOpen: false, momentum: false, screenReader: false, settling: false };

/**
 * 탭 틀: 탭 화면들을 가로 넘기기 틀로 감싼다 (DR-87, motion.md "탭 사이 밀기"). 라우트, 메뉴바 누름, 안드로이드 뒤로는 탭 내비게이터 그대로다.
 * 화면 하나하나는 `TabPagerScene`(내비게이터의 screenLayout)이 감싸 위치를 `(번호 - position) * 폭`으로 옮긴다.
 * 손길이 끝나면 `go`로 탭을 바꾼다. 바뀐 표시(메뉴바)는 내비게이터 상태가 바뀔 때 바로 따라온다 (움직이지 않음).
 */
export function TabPager({ count, children }: { count: number; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const window = useWindowDimensions();
  const position = useSharedValue(0);
  const width = useSharedValue(window.width);
  const zoneTouch = useSharedValue(false);
  const off = useSharedValue(false);
  const currentIndex = useSharedValue(0);
  const startIndex = useSharedValue(0);
  const index = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const anchor = useSharedValue(0);
  const swiped = useRef(false);
  const flags = useRef<TabSwipeFlags>({ ...INITIAL_FLAGS });
  const current = useRef<{ index: number; go: (index: number) => void }>({ index: 0, go: () => undefined });
  const segments = useSegments() as string[];
  width.value = window.width;

  // 꺼지는 때 (JS에서 읽는 것들)를 모아 한 값으로 UI 스레드에 둔다
  const apply = useCallback(() => {
    off.value = isTabSwipeDisabled(flags.current);
  }, [off]);
  const setFlag = useCallback(
    (patch: Partial<TabSwipeFlags>) => {
      flags.current = { ...flags.current, ...patch };
      apply();
    },
    [apply],
  );
  useEffect(() => {
    setFlag({ keyboardOpen: Keyboard.isVisible() });
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setFlag({ keyboardOpen: true }));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setFlag({ keyboardOpen: false }));
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => setFlag({ screenReader: on }));
    const reader = AccessibilityInfo.addEventListener("screenReaderChanged", (on) => setFlag({ screenReader: on }));
    return () => {
      show.remove();
      hide.remove();
      reader.remove();
    };
  }, [setFlag]);
  // 탭 위에 시트나 다른 화면이 쌓이면 주소 맨 앞이 (tabs)가 아니다
  const overlayOpen = segments[0] !== "(tabs)";
  useEffect(() => setFlag({ overlayOpen }), [overlayOpen, setFlag]);

  const commit = useCallback((target: number) => {
    setFlag({ settling: false });
    if (target !== current.current.index) {
      swiped.current = true;
      current.current.go(target);
    }
  }, [setFlag]);
  const settleEnd = useCallback(() => setFlag({ settling: false }), [setFlag]);
  const markSettling = useCallback(() => setFlag({ settling: true }), [setFlag]);

  const pan = usePanGesture({
    manualActivation: true,
    onTouchesDown: (event) => {
      "worklet";
      const touch = event.allTouches[0];
      if (event.numberOfTouches !== 1 || touch === undefined || off.value || zoneTouch.value || startsInScreenEdge(touch.absoluteX, width.value)) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      startX.value = touch.absoluteX;
      startY.value = touch.absoluteY;
      startIndex.value = currentIndex.value;
    },
    onTouchesMove: (event) => {
      "worklet";
      const touch = event.allTouches[0];
      if (touch === undefined) return;
      const decision = decideActivation(touch.absoluteX - startX.value, touch.absoluteY - startY.value);
      if (decision === "activate") GestureStateManager.activate(event.handlerTag);
      else if (decision === "fail") GestureStateManager.fail(event.handlerTag);
    },
    onActivate: (event) => {
      "worklet";
      anchor.value = event.translationX;
      index.value = startIndex.value;
      cancelAnimation(position);
      runOnJS(markSettling)();
    },
    onUpdate: (event) => {
      "worklet";
      position.value = dragPosition(index.value, event.translationX - anchor.value, width.value, count, reduceMotion);
    },
    onDeactivate: (event) => {
      "worklet";
      const dx = event.translationX - anchor.value;
      const target = releaseTarget(index.value, dx, event.velocityX, width.value, count);
      if (reduceMotion) {
        position.value = target;
        runOnJS(commit)(target);
        return;
      }
      position.value = withTiming(target, { duration: settleDuration(index.value, target), easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(commit)(target);
        else runOnJS(settleEnd)();
      });
    },
  });

  const pager = useMemo<Pager>(
    () => ({
      position,
      width,
      currentIndex,
      zoneTouch,
      swiped,
      setMomentum: (on) => setFlag({ momentum: on }),
      register: (next) => {
        current.current = next;
      },
    }),
    [position, width, currentIndex, zoneTouch, swiped, setFlag],
  );

  // 끝 탭에서 더 밀 때 드러나는 자리는 surface 바탕
  const rootStyle = useAnimatedStyle(() => ({
    backgroundColor: position.value < 0 || position.value > count - 1 ? color.surface : color.bg,
  }));

  return (
    <PagerContext.Provider value={pager}>
      <GestureDetector gesture={pan}>
        <Animated.View
          style={[styles.root, rootStyle]}
          // 손길마다 JS에서 먼저 읽는다: 입력칸 초점, 키보드. 구역 표시는 아래 자식(zone)이 이어서 켠다 (캡처가 먼저, 자식이 나중)
          onTouchStartCapture={() => {
            zoneTouch.value = false;
            setFlag({ inputFocused: TextInput.State.currentlyFocusedInput() != null, keyboardOpen: Keyboard.isVisible() });
          }}
        >
          {children}
        </Animated.View>
      </GestureDetector>
    </PagerContext.Provider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
