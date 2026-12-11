import { useContext, useEffect, useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import { AccessibilityInfo, Platform, Pressable, View, findNodeHandle } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "../../Text";
import { BlockButton } from "../../base/BlockButton";
import { Icon } from "../../base/Icon";
import { PillButton } from "../../base/PillButton";
import { PulseDots } from "../../base/PulseDots";
import {
  A11Y_STEP_SEC,
  BOTTOM_GAP,
  CENTER_PLAY_ICON,
  CONTROL_ICON,
  ENDED_BOTTOM_GAP,
  FADE_MS,
  FAILED_ICON,
  HIDE_AFTER_MS,
  KNOB,
  LOADING_DELAY_MS,
  TOP_GAP,
  TRACK_HIT_SLOP,
  styles,
} from "./IntroVideo.styles";

export type IntroVideoStatus = "loading" | "playing" | "paused" | "ended" | "failed";

export type IntroVideoLabels = {
  /** "닫기" */
  close: string;
  /** "소리 끄기" (소리가 켜져 있을 때) */
  mute: string;
  /** 소리가 꺼져 있을 때 */
  unmute: string;
  /** 가운데 재생 (멈춤, 끝이 아닐 때 화면 읽기 이름) */
  play: string;
  /** 재생 중 가운데 (화면 읽기 이름) */
  pause: string;
  /** 진행 막대 (화면 읽기 이름) */
  seek: string;
  /** "영상을 불러오지 못했어요" */
  failedTitle: string;
  /** "인터넷 연결을 확인하고 다시 시도해 주세요" */
  failedSub: string;
  /** "다시 시도" */
  retry: string;
  /** "{내 용이 이름}에게 시켜 보기" */
  ask: string;
  /** "다시 보기" */
  replay: string;
};

export type IntroVideoProps = {
  status: IntroVideoStatus;
  /** 영상 그림 (앱이 재생기 화면을 넣는다, contain으로 꽉). 부품은 재생기를 모른다 */
  video?: ReactNode;
  positionSec: number;
  durationSec: number;
  /** "0:12 / 0:52" */
  timeLabel: (positionSec: number, durationSec: number) => string;
  muted: boolean;
  labels: IntroVideoLabels;
  onClose: () => void;
  onToggleMute: () => void;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (sec: number) => void;
  onRetry: () => void;
  onAsk: () => void;
  onReplay: () => void;
};

/** 아래로 쓸어 닫는 거리와 속도 (PhotoViewer와 같다) */
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

type SeekBarProps = { positionSec: number; durationSec: number; label: string; valueText: string; onSeek: (sec: number) => void; onDragging: (dragging: boolean) => void };

/** 진행 막대 4 (흰 0.35 위 흰 채움, 손잡이 14). 끌면 손잡이가 따라오고, 놓으면 그 자리로 (누른 자리로도). 화면 읽기는 조절(5초씩). */
function SeekBar({ positionSec, durationSec, label, valueText, onSeek, onDragging }: SeekBarProps) {
  const width = useRef(0);
  const [dragSec, setDragSec] = useState<number | null>(null);
  const shown = dragSec ?? positionSec;
  const ratio = durationSec > 0 ? clamp(shown / durationSec, 0, 1) : 0;
  const at = (x: number): number => (width.current > 0 ? clamp(x / width.current, 0, 1) * durationSec : 0);
  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    hitSlop: { top: TRACK_HIT_SLOP, bottom: TRACK_HIT_SLOP },
    onActivate: (event) => {
      onDragging(true);
      setDragSec(at(event.x));
    },
    onUpdate: (event) => setDragSec(at(event.x)),
    onDeactivate: (event) => {
      onSeek(at(event.x));
      setDragSec(null);
      onDragging(false);
    },
  });
  const onLayout = (event: LayoutChangeEvent) => {
    width.current = event.nativeEvent.layout.width;
  };
  return (
    <GestureDetector gesture={drag}>
      <View
        testID="intro-video-seek"
        style={styles.track}
        onLayout={onLayout}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => {
          const delta = event.nativeEvent.actionName === "increment" ? A11Y_STEP_SEC : event.nativeEvent.actionName === "decrement" ? -A11Y_STEP_SEC : 0;
          if (delta !== 0) onSeek(clamp(positionSec + delta, 0, durationSec));
        }}
      >
        <View style={styles.trackDim} />
        <View testID="intro-video-seek-fill" style={[styles.trackFill, { width: `${ratio * 100}%` }]} />
        <View testID="intro-video-seek-knob" style={[styles.knob, { left: `${ratio * 100}%`, marginLeft: -KNOB / 2 }]} />
      </View>
    </GestureDetector>
  );
}

function RoundControl({ icon, label, onPress, testID }: { icon: "close" | "volume"; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.control}>
      <View style={styles.controlDim} />
      <Icon name={icon} size={CONTROL_ICON} color="bg" />
    </Pressable>
  );
}

/**
 * 용이 소개 영상 재생 화면 (IntroVideoPlayer, IntroVideoStates 보드, DR-113). 검정 바탕, 영상은 앱이 넣는다.
 * 재생 중: 위 닫기와 소리, 아래 진행 막대와 시간. 손을 안 대면 3초 뒤 150ms로 사라지고 화면을 누르면 다시 보인다 (동작 줄이기면 사라지지 않는다).
 * 보일 때 가운데를 누르면 멈춤과 재생. 멈춤: 가운데 재생 원 72. 끝: 검정 0.55 막과 두 버튼. 불러오는 중: 300ms 뒤 흰 점.
 * 실패: 이유와 "다시 시도". 닫기는 늘 있다. iOS는 아래로 쓸어 닫는다 (안드로이드 뒤로는 라우터 몫). 열리면 초점은 재생 버튼.
 */
export function IntroVideo({ status, video, positionSec, durationSec, timeLabel, muted, labels, onClose, onToggleMute, onPlay, onPause, onSeek, onRetry, onAsk, onReplay }: IntroVideoProps) {
  const insets = useContext(SafeAreaInsetsContext);
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [touch, setTouch] = useState(0);
  const [slowLoading, setSlowLoading] = useState(false);
  const centerRef = useRef<ComponentRef<typeof Pressable>>(null);
  const opacity = useSharedValue(1);
  const top = (insets?.top ?? 0) + TOP_GAP;
  const bottom = (insets?.bottom ?? 0) + BOTTOM_GAP;

  // 초점은 재생 버튼 (가운데). 불러오는 동안은 버튼이 없어서, 처음 재생이나 멈춤이 될 때 한 번
  const showsBar = status === "playing" || status === "paused";
  const focused = useRef(false);
  useEffect(() => {
    if (!showsBar || focused.current) return;
    focused.current = true;
    const node = centerRef.current ? findNodeHandle(centerRef.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }, [showsBar]);

  // 재생 중에만, 손을 안 대면 3초 뒤 숨김. 동작 줄이기, 막대를 끄는 중에는 숨기지 않는다
  const hides = status === "playing" && !reduced && !dragging;
  useEffect(() => {
    if (!hides || !visible) return;
    const timer = setTimeout(() => setVisible(false), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [hides, visible, touch]);
  useEffect(() => {
    if (!hides) setVisible(true);
  }, [hides]);
  useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, { duration: FADE_MS });
  }, [visible, opacity]);

  useEffect(() => {
    if (status !== "loading") {
      setSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoading(true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const bump = () => setTouch((n) => n + 1);

  const onCenter = () => {
    bump();
    if (!visible) {
      setVisible(true);
      return;
    }
    if (status === "playing") onPause();
    else if (status === "paused") onPlay();
  };

  const dismiss = usePanGesture({
    runOnJS: true,
    enabled: Platform.OS === "ios",
    activeOffsetY: 12,
    failOffsetX: [-12, 12],
    onDeactivate: (event) => {
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) onClose();
    },
  });

  const hiddenA11y = visible ? {} : { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const };
  const centerLabel = status === "playing" ? labels.pause : labels.play;

  return (
    <GestureHandlerRootView testID="intro-video" style={styles.root}>
      <View style={styles.video} pointerEvents="none">
        {video}
      </View>
      {status === "ended" ? <View testID="intro-video-ended-dim" style={styles.endedDim} pointerEvents="none" /> : null}
      <GestureDetector gesture={dismiss}>
        <Pressable
          ref={centerRef}
          testID="intro-video-center"
          style={styles.tap}
          accessibilityRole="button"
          accessibilityLabel={centerLabel}
          accessibilityElementsHidden={!showsBar}
          importantForAccessibility={showsBar ? "auto" : "no-hide-descendants"}
          onPress={onCenter}
        />
      </GestureDetector>

      {status === "paused" ? (
        <View style={styles.center} pointerEvents="none">
          <View testID="intro-video-play" style={styles.centerPlay}>
            <View style={styles.centerPlayDim} />
            <Icon name="play" size={CENTER_PLAY_ICON} color="bg" />
          </View>
        </View>
      ) : null}

      {status === "loading" && slowLoading ? (
        <View style={styles.center} pointerEvents="none">
          <PulseDots size={8} count={3} tone="inverse" />
        </View>
      ) : null}

      {status === "failed" ? (
        <View testID="intro-video-failed" style={styles.failed} pointerEvents="box-none">
          <Icon name="alert" size={FAILED_ICON} color="bg" />
          <Text style={styles.failedTitle}>{labels.failedTitle}</Text>
          <Text style={styles.failedSub}>{labels.failedSub}</Text>
          <PillButton kind="plain" size="md" label={labels.retry} onPress={onRetry} />
        </View>
      ) : null}

      {status === "ended" ? (
        <View testID="intro-video-ended" style={[styles.ended, { bottom: (insets?.bottom ?? 0) + ENDED_BOTTOM_GAP }]}>
          <BlockButton kind="inverse" label={labels.ask} onPress={onAsk} />
          <BlockButton kind="inverseOutline" label={labels.replay} onPress={onReplay} />
        </View>
      ) : null}

      <Animated.View testID="intro-video-top" style={[styles.top, { top }, fade]} pointerEvents={visible ? "box-none" : "none"} {...hiddenA11y}>
        <RoundControl
          testID="intro-video-close"
          icon="close"
          label={labels.close}
          onPress={() => {
            bump();
            onClose();
          }}
        />
        <RoundControl
          testID="intro-video-mute"
          icon="volume"
          label={muted ? labels.unmute : labels.mute}
          onPress={() => {
            bump();
            onToggleMute();
          }}
        />
      </Animated.View>

      {showsBar ? (
        <Animated.View testID="intro-video-bottom" style={[styles.bottom, { bottom }, fade]} pointerEvents={visible ? "box-none" : "none"} {...hiddenA11y}>
          <SeekBar
            positionSec={positionSec}
            durationSec={durationSec}
            label={labels.seek}
            valueText={timeLabel(positionSec, durationSec)}
            onSeek={(sec) => {
              bump();
              onSeek(sec);
            }}
            onDragging={(next) => {
              bump();
              setDragging(next);
            }}
          />
          <Text testID="intro-video-time" accessible={false} style={styles.time}>
            {timeLabel(positionSec, durationSec)}
          </Text>
        </Animated.View>
      ) : null}
    </GestureHandlerRootView>
  );
}
