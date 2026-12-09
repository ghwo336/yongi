import { useEffect } from "react";
import { AccessibilityInfo, Platform, Pressable, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { color, opacity } from "../../tokens";
import { ICON, RETRY_HIT_SLOP, styles } from "./SendNote.styles";

export type SendNoteProps =
  | { kind: "stopped"; label: string }
  | { kind: "failed"; label: string; retryLabel: string; onRetry: () => void; disabled?: boolean };

/**
 * 내 말풍선 바로 아래 오른쪽 작은 줄 (DR-90). stopped: "멈췄어요". failed: "답을 받지 못했어요" + 글자 버튼 "다시 보내기" (끊김이면 비활성).
 * failed는 나타날 때 한 번 읽어 준다. 다시 보내기는 사람이 누를 때만 (자동으로 다시 보내지 않는다, 같은 clientMessageId는 쓰는 쪽이 지킨다).
 */
export function SendNote(props: SendNoteProps) {
  const failedLabel = props.kind === "failed" ? props.label : undefined;
  useEffect(() => {
    if (failedLabel !== undefined && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(failedLabel);
  }, [failedLabel]);
  if (props.kind === "stopped") {
    return (
      <View testID="send-note" style={styles.wrap}>
        <Text style={styles.stopped}>{props.label}</Text>
      </View>
    );
  }
  const { label, retryLabel, onRetry, disabled } = props;
  return (
    <View testID="send-note" style={styles.wrap}>
      <Icon name="alert" size={ICON} color="danger" />
      <Text accessibilityLiveRegion="polite" style={styles.failed}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={retryLabel}
        accessibilityState={{ disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={onRetry}
        hitSlop={RETRY_HIT_SLOP}
        style={({ pressed }) => [styles.retry, pressed && !disabled ? { opacity: opacity.pressed } : null, disabled ? { opacity: opacity.switchOff } : null]}
      >
        <Text style={[styles.retryText, disabled ? { color: color.muted } : null]}>{retryLabel}</Text>
      </Pressable>
    </View>
  );
}
