import { useEffect } from "react";
import { AccessibilityInfo, Platform, Pressable, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { color, opacity } from "../../tokens";
import { FIX_HIT_SLOP, ICON, RETRY_HIT_SLOP, styles } from "./SendNote.styles";

export type SendNoteProps =
  | { kind: "stopped"; label: string }
  | { kind: "failed"; label: string; retryLabel: string; onRetry: () => void; disabled?: boolean }
  /** DR-94: 다시 보내도 같은 거절 (말이 너무 길다 등). 이유(danger) 한 줄 + 그 아래 "고쳐 쓰기". 누르면 그 글이 입력칸으로 돌아가고 내 말풍선이 지워지는 것은 쓰는 쪽이 한다 */
  | { kind: "fix"; label: string; fixLabel: string; onFix: () => void };

/**
 * 내 말풍선 바로 아래 오른쪽 작은 줄 (DR-90). stopped: "멈췄어요". failed: "답을 받지 못했어요" + 글자 버튼 "다시 보내기" (끊김이면 비활성).
 * fix (DR-94): 이유 한 줄(경고 아이콘 + danger 12) 아래 줄에 글자 버튼 "고쳐 쓰기" (다시 보내기가 없다: 같은 말은 같은 거절이다). failed와 fix는 나타날 때 한 번 읽어 준다. 다시 보내기는 사람이 누를 때만 (자동으로 다시 보내지 않는다, 같은 clientMessageId는 쓰는 쪽이 지킨다).
 */
export function SendNote(props: SendNoteProps) {
  const failedLabel = props.kind === "failed" || props.kind === "fix" ? props.label : undefined;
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
  if (props.kind === "fix") {
    const { label, fixLabel, onFix } = props;
    return (
      <View testID="send-note" style={styles.fixWrap}>
        <View style={styles.fixReason}>
          <Icon name="alert" size={ICON} color="danger" />
          <Text accessibilityLiveRegion="polite" style={styles.failed}>
            {label}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fixLabel}
          onPress={onFix}
          hitSlop={FIX_HIT_SLOP}
          style={({ pressed }) => [styles.fix, pressed ? { opacity: opacity.pressed } : null]}
        >
          <Text style={styles.retryText}>{fixLabel}</Text>
        </Pressable>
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
