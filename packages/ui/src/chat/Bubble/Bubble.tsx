import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import { Text } from "../../Text";
import { PulseDots } from "../../base/PulseDots";
import { useYongiTheme } from "../../base/theme";
import { color } from "../../tokens";
import { MAX_WIDTH, REVEAL_MAX_MS, REVEAL_TICK_MS, styles } from "./Bubble.styles";

export type BubbleProps = {
  from: "me" | "yongi";
  text: string;
  speakerLabel: string;
  footnote?: string;
  children?: ReactNode;
  /**
   * 용이 글만 새로 나타날 때 true: 글자가 차례로 드러난다 (전체 0.5초 이하, 동작 줄이기면 즉시).
   * 높이는 완성된 글 기준으로 처음부터 잡는다. 끝나면 완성된 글을 한 번 읽어 준다 (글자마다 읽지 않는다).
   * 켜면 같은 글을 MessageList announceOf로 또 읽히지 않는다. 기본 꺼짐 (내 말, 불러온 옛 기록).
   */
  reveal?: boolean;
  /**
   * 너비를 고정한다 (평가 말풍선: 시안 OrderDone 보드 width 280). 없으면 글 너비에 맞추고 최대 300 / 320.
   * 안쪽 얼굴 칸이 flex: 1이라 글 너비로 줄면 칸이 찌그러진다.
   */
  width?: number;
  /** 오른쪽, 아래 안쪽 여백을 기본(16, 11)과 다르게 (평가 말풍선: 오른쪽 12, 아래 12). */
  inset?: { right: number; bottom: number };
  /**
   * 용이가 답을 쓰기 전 기다림 말풍선 (DR-90): 글 없이 점 8 x 3 꽃색만 (안쪽 18 18, 높이 44, DR-94). 나타날 때 읽어 준다 (waitingLabel, 한 번, polite).
   * 켜면 text는 쓰지 않는다 (빈 글). 첫 글자가 오면 쓰는 쪽이 waiting을 끄고 글을 넣는다 (같은 자리).
   */
  waiting?: boolean;
  /** 기다림 말풍선의 읽기 글: "꽃용이가 답을 쓰는 중" */
  waitingLabel?: string;
};

/** 드러난 글자 수. reveal이 아니면 전부. 보이지 않는 나머지는 투명한 글로 그려 줄바꿈과 높이가 처음부터 정해진다. */
function useRevealed(text: string, enabled: boolean): number {
  const [count, setCount] = useState(enabled ? 0 : text.length);
  useEffect(() => {
    if (!enabled) {
      setCount(text.length);
      return;
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    let alive = true;
    setCount(0);
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!alive) return;
      if (reduced || text.length === 0) {
        setCount(text.length);
        return;
      }
      const started = Date.now();
      timer = setInterval(() => {
        const next = Math.min(text.length, Math.ceil(((Date.now() - started) / REVEAL_MAX_MS) * text.length));
        setCount(next);
        if (next >= text.length && timer) clearInterval(timer);
      }, REVEAL_TICK_MS);
    });
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [text, enabled]);
  return count;
}

/** 말풍선. 나(오른쪽, accent 바탕 흰 글자), 용이(왼쪽, surface 바탕). 마크다운 없이 받은 글 그대로. 읽을 때 speakerLabel이 앞에 붙는다. */
export function Bubble({ from, text, speakerLabel, footnote, children, reveal, width, inset, waiting, waitingLabel }: BubbleProps) {
  const theme = useYongiTheme();
  const me = from === "me";
  const enabled = Boolean(reveal) && !me;
  const count = useRevealed(text, enabled);
  const done = count >= text.length;
  useEffect(() => {
    if (enabled && done && text.length > 0 && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(`${speakerLabel}: ${text}`);
    // 글이 끝까지 드러났을 때 한 번 (speakerLabel 바뀜으로 다시 읽지 않는다)
  }, [enabled, done, text]);
  const waitingRead = waiting === true ? (waitingLabel ?? speakerLabel) : undefined;
  useEffect(() => {
    if (waitingRead !== undefined && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(waitingRead);
  }, [waitingRead]);
  if (waiting === true) {
    return (
      <View style={[styles.wrap, styles.wrapYongi]}>
        <View testID="bubble-waiting" accessible accessibilityLabel={waitingRead} accessibilityLiveRegion="polite" style={[styles.bubble, styles.waiting, { backgroundColor: color.surface }]}>
          <PulseDots size={8} count={3} tone="accent" />
        </View>
      </View>
    );
  }
  const maxWidth = me ? MAX_WIDTH.me : children ? MAX_WIDTH.yongiWithChildren : MAX_WIDTH.yongi;
  return (
    <View style={[styles.wrap, me ? styles.wrapMe : styles.wrapYongi]}>
      <View
        testID="bubble"
        style={[
          styles.bubble,
          width !== undefined ? { width } : { maxWidth },
          inset !== undefined ? { paddingRight: inset.right, paddingBottom: inset.bottom } : null,
          { backgroundColor: me ? theme.accent : color.surface },
        ]}
      >
        <Text accessibilityLabel={`${speakerLabel}: ${text}`} style={[styles.text, me ? styles.textMe : styles.textYongi]}>
          {done ? text : text.slice(0, count)}
          {done ? null : <Text style={styles.unrevealed}>{text.slice(count)}</Text>}
        </Text>
        {children}
      </View>
      {footnote ? <Text style={styles.footnote}>{footnote}</Text> : null}
    </View>
  );
}
