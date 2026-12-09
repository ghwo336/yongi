import { Bubble } from "@yongi/ui";
import { useEffect } from "react";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

/** 점이 글 말풍선이 될 때 150ms 페이드 (motion.md "기다림 점 → 글 말풍선", 동작 줄이기면 바로) */
const FADE_MS = 150;

/**
 * 용이 자리의 말풍선 하나 (DR-90): 글이 오기 전에는 기다림 점, 첫 글자가 오면 같은 자리에서 글 말풍선이 된다.
 * 글은 오는 대로 늘어난다 (토큰 묶음이 이미 프레임마다 묶여 온다).
 */
export function ReplyBubble({ text, speakerLabel, waitingLabel }: { text: string; speakerLabel: string; waitingLabel: string }) {
  const reduced = useReducedMotion();
  const waiting = text === "";
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (waiting) {
      opacity.value = 1;
      return;
    }
    if (reduced) {
      opacity.value = 1;
      return;
    }
    opacity.value = 0.4;
    opacity.value = withTiming(1, { duration: FADE_MS });
  }, [waiting, reduced, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View testID="reply-bubble" style={fade}>
      <Bubble from="yongi" text={text} speakerLabel={speakerLabel} {...(waiting ? { waiting: true, waitingLabel } : {})} />
    </Animated.View>
  );
}
