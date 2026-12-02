import { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

/** 화면 읽기 프로그램에 한 번 알린다 (iOS announce, 안드로이드도 같은 호출이 live region 알림으로 간다). */
export function announce(text: string): void {
  try {
    AccessibilityInfo.announceForAccessibility(text);
  } catch {
    // 알림을 못 해도 화면은 그대로
  }
}

/** 글이 이 컴포넌트 안에서 새로 나타날 때 한 번 알린다 (처음부터 있던 글, 기록을 다시 열 때는 알리지 않는다). */
export function useAnnounceWhenShown(text: string | undefined): void {
  const before = useRef(text);
  useEffect(() => {
    if (before.current === undefined && text !== undefined) announce(text);
    before.current = text;
  }, [text]);
}
