import { useEffect, useRef } from "react";

export type PressableTab = "chat" | "errands" | "peers" | "perms" | "me";

const listeners = new Map<PressableTab, Set<() => void>>();

/** 지금 탭을 다시 눌렀다 (navigation.md "탭 다시 누름"). 그 탭 화면이 듣고 스크롤한다. */
export function emitTabRepress(tab: PressableTab): void {
  for (const listener of [...(listeners.get(tab) ?? [])]) listener();
}

/** 그 탭을 다시 누르면 `handler`를 부른다. 탭 화면의 컨테이너가 쓴다. */
export function useTabRepress(tab: PressableTab, handler: () => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const listener = () => latest.current();
    const set = listeners.get(tab) ?? new Set<() => void>();
    set.add(listener);
    listeners.set(tab, set);
    return () => void set.delete(listener);
  }, [tab]);
}
