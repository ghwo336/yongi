import { useRef } from "react";
import type { ComponentRef } from "react";
import { Pressable, View } from "react-native";
import { TextInput } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { color } from "../../tokens";
import { ICON, MIC_HIT_SLOP, SEND_HIT_SLOP, SEND_STROKE, styles } from "./Composer.styles";

export type ComposerProps = {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  placeholder: string;
  micLabel: string;
  sendLabel: string;
  submitBlocked?: boolean;
};

/**
 * 입력창. 글이 없으면 검정 마이크 버튼, 있으면 꽃색 보내기 버튼이 그 자리에 선다. 키보드 return도 보내기.
 * 마이크는 Q-13 전까지 입력칸에 초점만 준다 (기기 받아쓰기). 보내기 막힘(submitBlocked)은 모양 그대로 두고 보내지 않는다.
 */
export function Composer({ value, onChange, onSubmit, placeholder, micLabel, sendLabel, submitBlocked }: ComposerProps) {
  const theme = useYongiTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const typing = value.trim().length > 0;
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
      {typing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendLabel}
          onPress={submit}
          hitSlop={SEND_HIT_SLOP}
          style={[styles.send, { backgroundColor: theme.accent }]}
        >
          <Icon name="send" size={ICON} color="bg" strokeWidth={SEND_STROKE} />
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={micLabel} onPress={() => input.current?.focus()} hitSlop={MIC_HIT_SLOP} style={styles.mic}>
          <Icon name="mic" size={ICON} color="bg" />
        </Pressable>
      )}
    </View>
  );
}
