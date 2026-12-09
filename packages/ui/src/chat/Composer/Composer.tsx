import { useEffect, useRef } from "react";
import type { ComponentRef, ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Text, TextInput } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { PressableScale } from "../../press";
import { color, opacity, radius } from "../../tokens";
import {
  ATTACH_HIT_SLOP,
  ATTACH_ICON,
  BAND_CANCEL_HIT_SLOP,
  BAND_CANCEL_ICON,
  BAND_ICON,
  CROSSFADE_MS,
  ICON,
  MIC_HIT_SLOP,
  SEND_HIT_SLOP,
  SEND_STROKE,
  TOP_RADIUS,
  styles,
} from "./Composer.styles";

export type ComposerProps = {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  placeholder: string;
  micLabel: string;
  sendLabel: string;
  submitBlocked?: boolean;
  /** 왼쪽 사진 버튼 (DR-86, 이 버튼 하나만 둔다: + 메뉴는 없다). disabled는 4장이 찼거나 끊김일 때 (아이콘 chevron) */
  attach?: { label: string; onPress: () => void; disabled?: boolean };
  /** 입력칸 위 자리 (PhotoTray). 있으면 모서리 24 (없으면 26), 높이는 내용대로 */
  top?: ReactNode;
  /** 글이 없어도 사진이 있으면 보내기 버튼 */
  hasAttachments?: boolean;
  /** 올리는 중이거나 실패한 사진이 있어 보낼 수 없다: 보내기 버튼이 surface 바탕 + chevron 화살표 (DR-30 비활성) */
  sendDisabled?: boolean;
  /**
   * 용이가 답을 쓰는 동안 입력이 비어 있으면 마이크 자리가 멈추기 버튼 (DR-90: ink 원 40, 흰 네모 12 모서리 3, 읽기 label).
   * 같은 40 자리에서 투명도만 바뀐다 (마이크, 보내기와 같은 100ms 크로스페이드). 글을 쓰기 시작하면 보내기 버튼이 된다.
   */
  stop?: { label: string; onPress: () => void };
  /**
   * 입력칸에 초점을 달라는 신호 (DR-93: 용이끼리 "꽃용이에게 말하기"가 대화 탭으로 와서 커서와 키보드를 연다, 글은 넣지 않는다).
   * 값이 바뀔 때마다 한 번 초점을 준다 (처음 그릴 때 값은 무시한다: 이미 지난 신호로 키보드가 열리지 않게). 쓰는 쪽이 요청마다 하나씩 늘린다.
   */
  focusSignal?: number;
  /**
   * 상대 물음에 답하는 중 띠 (DR-102, 입력칸 맨 위: 회색 바탕 34, reply 아이콘 14 + "별용이에게 답하는 중" + 오른쪽 x). 있으면 이 입력칸의 말이 상대에게 간다.
   * `label`은 띠 글 전체, `emphasis`는 그 안에서 굵게 그릴 이름 ("별용이", 없으면 굵은 곳 없음). x(`onCancel`)는 띠만 닫는다 (쓰던 글은 그대로).
   */
  replyTo?: { label: string; emphasis?: string; cancelLabel: string; onCancel: () => void };
};

/** 답하는 중 띠. 바깥 모서리에 맞춰 위쪽 두 모서리만 둥글다 (바깥 테두리 1을 뺀 값) */
function ReplyBand({ label, emphasis, cancelLabel, onCancel, corner }: NonNullable<ComposerProps["replyTo"]> & { corner: number }) {
  const at = emphasis === undefined ? -1 : label.indexOf(emphasis);
  return (
    <View testID="composer-reply-band" accessible accessibilityLabel={label} style={[styles.band, { borderTopLeftRadius: corner, borderTopRightRadius: corner }]}>
      <Icon name="reply" size={BAND_ICON} color="muted" />
      <Text style={styles.bandText}>
        {at < 0 ? (
          label
        ) : (
          <>
            {label.slice(0, at)}
            <Text style={styles.bandEmphasis}>{emphasis}</Text>
            {label.slice(at + (emphasis?.length ?? 0))}
          </>
        )}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={onCancel} hitSlop={BAND_CANCEL_HIT_SLOP} style={({ pressed }) => [styles.bandCancel, pressed ? { opacity: opacity.pressed } : null]}>
        <Icon name="close" size={BAND_CANCEL_ICON} color="muted" />
      </Pressable>
    </View>
  );
}

/** 보이지 않는 쪽 버튼은 읽기와 눌림에서 빠진다 */
function hiddenWhen(hidden: boolean) {
  return hidden ? ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const) : {};
}

/**
 * 입력창. 글이 없으면 검정 마이크 버튼, 있으면 꽃색 보내기 버튼이 그 자리에 선다. 키보드 return도 보내기.
 * 마이크는 Q-13 전까지 입력칸에 초점만 준다 (기기 받아쓰기). 보내기 막힘(submitBlocked)은 모양 그대로 두고 보내지 않는다.
 */
export function Composer({ value, onChange, onSubmit, placeholder, micLabel, sendLabel, submitBlocked, attach, top, hasAttachments, sendDisabled, stop, focusSignal, replyTo }: ComposerProps) {
  const theme = useYongiTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const handledFocus = useRef(0); // 0에서 시작: 마운트 전에 이미 올라간 신호도 놓치지 않는다
  useEffect(() => {
    if (focusSignal === undefined || focusSignal === 0 || focusSignal === handledFocus.current) return;
    handledFocus.current = focusSignal;
    input.current?.focus();
  }, [focusSignal]);
  const typing = value.trim().length > 0 || Boolean(hasAttachments);
  const reduced = useReducedMotion();
  /** 마이크와 보내기는 같은 자리에서 투명도만 바뀐다 (100ms 크로스페이드, 동작 줄이기면 즉시). 자리와 크기는 그대로. */
  const sendOpacity = useSharedValue(typing ? 1 : 0);
  useEffect(() => {
    sendOpacity.value = withTiming(typing ? 1 : 0, { duration: reduced ? 0 : CROSSFADE_MS });
  }, [typing, reduced, sendOpacity]);
  const stopShown = !typing && stop !== undefined;
  const stopOpacity = useSharedValue(stopShown ? 1 : 0);
  useEffect(() => {
    stopOpacity.value = withTiming(stopShown ? 1 : 0, { duration: reduced ? 0 : CROSSFADE_MS });
  }, [stopShown, reduced, stopOpacity]);
  const sendFade = useAnimatedStyle(() => ({ opacity: sendOpacity.value }));
  const stopFade = useAnimatedStyle(() => ({ opacity: stopOpacity.value }));
  const micFade = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - sendOpacity.value - stopOpacity.value) }));
  const submit = () => {
    if (!typing || submitBlocked || sendDisabled) return;
    onSubmit();
  };
  const extras = Boolean(attach) || Boolean(top) || Boolean(replyTo);
  return (
    <View testID="composer" style={[styles.shell, top ? styles.shellTop : null]}>
      {replyTo !== undefined ? <ReplyBand {...replyTo} corner={(top ? TOP_RADIUS : radius.input) - 1} /> : null}
      {top}
      <View testID="composer-row" style={[styles.row, extras ? styles.rowExtras : null, attach ? styles.rowAttach : typing ? styles.rowTyping : styles.rowEmpty]}>
        {attach ? (
          // 바탕 없는 아이콘 버튼이라 누르는 동안 투명도 0.6 (크기 0.97은 채운 원만, DR-92). 비활성이면 반응 없음
          <Pressable
            testID="composer-attach"
            accessibilityRole="button"
            accessibilityLabel={attach.label}
            accessibilityState={{ disabled: Boolean(attach.disabled) }}
            disabled={attach.disabled}
            onPress={attach.onPress}
            hitSlop={ATTACH_HIT_SLOP}
            style={({ pressed }) => [styles.attach, pressed ? { opacity: opacity.pressed } : null]}
          >
            <Icon name="image" size={ATTACH_ICON} color={attach.disabled ? "chevron" : "muted"} />
          </Pressable>
        ) : typing ? null : (
          <View style={styles.spacer} />
        )}
        <TextInput
          ref={input}
          testID="composer-input"
          accessibilityLabel={placeholder}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={submit}
          placeholder={placeholder}
          placeholderTextColor={color.muted}
          returnKeyType="send"
          style={styles.input}
        />
        <View style={styles.slot}>
          <Animated.View pointerEvents={typing || stopShown ? "none" : "auto"} style={[styles.layer, micFade]} {...hiddenWhen(typing || stopShown)}>
            <PressableScale accessibilityRole="button" accessibilityLabel={micLabel} onPress={() => input.current?.focus()} hitSlop={MIC_HIT_SLOP} style={styles.mic}>
              <Icon name="mic" size={ICON} color="bg" />
            </PressableScale>
          </Animated.View>
          {stop !== undefined ? (
            <Animated.View pointerEvents={stopShown ? "auto" : "none"} style={[styles.layer, stopFade]} {...hiddenWhen(!stopShown)}>
              {/* 채운 원이라 마이크, 보내기와 같이 크기 0.97 (DR-92 답: 멈추기도 0.97) */}
              <PressableScale testID="composer-stop" accessibilityRole="button" accessibilityLabel={stop.label} onPress={stop.onPress} hitSlop={MIC_HIT_SLOP} style={styles.mic}>
                <View style={styles.stopSquare} />
              </PressableScale>
            </Animated.View>
          ) : null}
          <Animated.View pointerEvents={typing ? "auto" : "none"} style={[styles.layer, sendFade]} {...hiddenWhen(!typing)}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={sendLabel}
              onPress={submit}
              hitSlop={SEND_HIT_SLOP}
              accessibilityState={{ disabled: Boolean(sendDisabled) }}
              disabled={sendDisabled}
              style={[styles.send, { backgroundColor: sendDisabled ? color.surface : theme.accent }]}
            >
              <Icon name="send" size={ICON} color={sendDisabled ? "chevron" : "bg"} strokeWidth={SEND_STROKE} />
            </PressableScale>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}
