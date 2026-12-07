import { useEffect, useRef } from "react";
import type { ComponentRef } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { TextInput } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { color } from "../../tokens";
import { CROSSFADE_MS, ICON, MIC_HIT_SLOP, SEND_HIT_SLOP, SEND_STROKE, styles } from "./Composer.styles";

export type ComposerProps = {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  placeholder: string;
  micLabel: string;
  sendLabel: string;
  submitBlocked?: boolean;
};

/** 보이지 않는 쪽 버튼은 읽기와 눌림에서 빠진다 */
function hiddenWhen(hidden: boolean) {
  return hidden ? ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const) : {};
}

/**
 * 입력창. 글이 없으면 검정 마이크 버튼, 있으면 꽃색 보내기 버튼이 그 자리에 선다. 키보드 return도 보내기.
 * 마이크는 Q-13 전까지 입력칸에 초점만 준다 (기기 받아쓰기). 보내기 막힘(submitBlocked)은 모양 그대로 두고 보내지 않는다.
 */
export function Composer({ value, onChange, onSubmit, placeholder, micLabel, sendLabel, submitBlocked }: ComposerProps) {
  const theme = useYongiTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const typing = value.trim().length > 0;
  const reduced = useReducedMotion();
  /** 마이크와 보내기는 같은 자리에서 투명도만 바뀐다 (120ms 크로스페이드, 동작 줄이기면 즉시). 자리와 크기는 그대로. */
  const sendOpacity = useSharedValue(typing ? 1 : 0);
  useEffect(() => {
    sendOpacity.value = withTiming(typing ? 1 : 0, { duration: reduced ? 0 : CROSSFADE_MS });
  }, [typing, reduced, sendOpacity]);
  const sendFade = useAnimatedStyle(() => ({ opacity: sendOpacity.value }));
  const micFade = useAnimatedStyle(() => ({ opacity: 1 - sendOpacity.value }));
  const submit = () => {
    if (!typing || submitBlocked) return;
    onSubmit();
  };
  return (
    <View testID="composer" style={[styles.bar, typing ? styles.barTyping : styles.barEmpty]}>
      {typing ? null : <View style={styles.spacer} />}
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
        <Animated.View pointerEvents={typing ? "none" : "auto"} style={[styles.layer, micFade]} {...hiddenWhen(typing)}>
          <Pressable accessibilityRole="button" accessibilityLabel={micLabel} onPress={() => input.current?.focus()} hitSlop={MIC_HIT_SLOP} style={styles.mic}>
            <Icon name="mic" size={ICON} color="bg" />
          </Pressable>
        </Animated.View>
        <Animated.View pointerEvents={typing ? "auto" : "none"} style={[styles.layer, sendFade]} {...hiddenWhen(!typing)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sendLabel}
            onPress={submit}
            hitSlop={SEND_HIT_SLOP}
            style={[styles.send, { backgroundColor: theme.accent }]}
          >
            <Icon name="send" size={ICON} color="bg" strokeWidth={SEND_STROKE} />
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}
