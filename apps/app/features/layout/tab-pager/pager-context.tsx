import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef, MutableRefObject, ReactNode } from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";

/** 옆 탭은 지금 탭이 그려진 뒤 이만큼 있다가 미리 그린다 */
const PRELOAD_DELAY_MS = 400;

export type Pager = {
  /** 소수 탭 번호. 쉴 때는 지금 탭 번호, 끄는 동안은 그 사이 값 */
  position: SharedValue<number>;
  width: SharedValue<number>;
  /** 내비게이터가 가진 지금 탭 번호 */
  currentIndex: SharedValue<number>;
  /** 이 손길이 밀기를 쓰면 안 되는 자리(PhotoStrip, 입력창, 메뉴바)에서 시작했다 */
  zoneTouch: SharedValue<boolean>;
  setMomentum: (on: boolean) => void;
  /** 밀기로 탭이 바뀌는 중이다 (새 탭 화면이 화면 읽기 초점을 가져간다, 메뉴바 누름으로 바뀔 때는 켜지 않는다) */
  swiped: MutableRefObject<boolean>;
  register: (current: { index: number; go: (index: number) => void }) => void;
};

export const PagerContext = createContext<Pager | null>(null);



/** 지금 탭 번호와 탭 바꾸기 함수를 틀에 알린다 (메뉴바를 그리는 곳에서). 탭이 바뀌면 틀 위치를 바로 맞춘다 (메뉴바 누름은 움직임 없음). */
export function TabPagerSync({ index, go }: { index: number; go: (index: number) => void }) {
  const pager = useContext(PagerContext);
  useLayoutEffect(() => {
    pager?.register({ index, go });
  });
  useLayoutEffect(() => {
    if (!pager) return;
    cancelAnimation(pager.position);
    pager.currentIndex.value = index;
    pager.position.value = index;
  }, [index, pager]);
  return null;
}

/**
 * 탭 화면 하나를 지금 위치에 따라 옆으로 옮긴다 (번호 - 위치) * 폭. 네 화면은 모두 붙어 있고 안 보이는 것은 화면 밖에 있다.
 * 옆 탭은 지금 탭이 처음 그려진 뒤(첫 그리기 뒤 한가할 때) 미리 그려 둔다. 지금 탭이 아닌 화면은 화면 읽기에서 숨긴다.
 */
export function TabPagerScene({ index, focused, children }: { index: number; focused: boolean; children: ReactNode }) {
  const pager = useContext(PagerContext);
  const [ready, setReady] = useState(focused);
  const host = useRef<ComponentRef<typeof Animated.View>>(null);
  useEffect(() => {
    if (ready) return undefined;
    const task = setTimeout(() => setReady(true), PRELOAD_DELAY_MS);
    return () => clearTimeout(task);
  }, [ready]);
  if (focused && !ready) setReady(true);
  // 밀기로 넘어왔으면 화면 읽기 초점을 이 탭 맨 위(제목)로 옮긴다 (motion.md "탭 사이 밀기" 화면 읽기)
  useEffect(() => {
    if (!focused || !pager?.swiped.current) return;
    pager.swiped.current = false;
    if (host.current) AccessibilityInfo.sendAccessibilityEvent(host.current, "focus");
  }, [focused, pager]);
  const style = useAnimatedStyle(() => (pager ? { transform: [{ translateX: (index - pager.position.value) * pager.width.value }] } : {}));
  return (
    <Animated.View ref={host} aria-hidden={!focused} style={[styles.scene, style]}>
      {ready ? children : null}
    </Animated.View>
  );
}


/**
 * 밀기를 쓰지 않는 자리 (가로로 넘기는 목록, 입력창, 메뉴바). 이 자리에서 시작한 손길은 탭 밀기가 아니다.
 * 반환한 속성을 그 자리의 View에 펼쳐 준다. 틀 밖(하네스, 시험)에서는 아무 일도 하지 않는다.
 */
export function useTabPagerZone(): { onTouchStart?: () => void } {
  const pager = useContext(PagerContext);
  return useMemo(() => (pager ? { onTouchStart: () => void (pager.zoneTouch.value = true) } : {}), [pager]);
}

/** 목록 관성 스크롤 중에는 밀기가 시작되지 않는다. 세로 목록의 onMomentumScrollBegin, onMomentumScrollEnd에 이어 준다. */
export function useTabPagerMomentum(): { onMomentumScrollBegin: () => void; onMomentumScrollEnd: () => void } {
  const pager = useContext(PagerContext);
  return useMemo(
    () => ({
      onMomentumScrollBegin: () => pager?.setMomentum(true),
      onMomentumScrollEnd: () => pager?.setMomentum(false),
    }),
    [pager],
  );
}

const styles = StyleSheet.create({ scene: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 } });
