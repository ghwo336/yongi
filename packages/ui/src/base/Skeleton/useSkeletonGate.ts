import { useEffect, useRef, useState } from "react";
import { motion } from "../../tokens";

/**
 * 뼈대를 보일지 정한다 (DR-91). 불러오는 중이 300ms(delayMs)를 넘겨야 뜨고, 300ms 안에 끝나면 아무것도 안 보인다.
 * 한 번 뜨면 끝나도 최소 500ms(minVisibleMs)는 둔다 (깜빡임 막기). 센 값은 motion.skeleton.
 */
export function useSkeletonGate(loading: boolean, delayMs: number = motion.skeleton.delayMs, minVisibleMs: number = motion.skeleton.minVisibleMs): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    if (loading) {
      if (visible) return;
      const timer = setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, delayMs);
      return () => clearTimeout(timer);
    }
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), Math.max(0, minVisibleMs - (Date.now() - shownAt.current)));
    return () => clearTimeout(timer);
  }, [loading, visible, delayMs, minVisibleMs]);
  return visible;
}
