import { useContext } from "react";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { opacity } from "../../tokens";
import { Text } from "../../Text";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Icon } from "../Icon";
import { PulseDots } from "../PulseDots";
import { BACK_ICON_SIZE, styles } from "./TopBar.styles";

export type TopBarProps = {
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
  /** 뒤로 갈 수 없는 동안 (시안 ComponentStates): 아이콘 투명도 0.4, 눌러도 부르지 않는다. */
  backDisabled?: boolean;
  /** 뒤로 아이콘 대신 회색 15 글자 버튼 (NoteEdit "그만"). onBack과 같이 오면 leftAction이 이긴다. */
  leftAction?: { label: string; onPress: () => void };
  /** 오른쪽 15 / 600 ink 글자 버튼 (NoteEdit "저장"). busy는 글 0.7 + 옆에 PulseDots(ink, 점 3), disabled는 글 chevron색 (DR-79), 둘 다 눌러도 부르지 않는다. */
  rightAction?: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
};

/** 쌓이는 화면 머리. 안전 영역(위)은 이 부품이 맡는다. onBack이 없으면 뒤로 버튼을 그리지 않고 머리 높이는 그대로. */
export function TopBar({ title, onBack, backLabel, right, backDisabled, leftAction, rightAction }: TopBarProps) {
  const insets = useContext(SafeAreaInsetsContext);
  const hasActions = Boolean(leftAction || rightAction);
  const rightInactive = Boolean(rightAction?.busy || rightAction?.disabled);
  return (
    <View testID="top-bar" style={[styles.bar, { paddingTop: insets?.top ?? 0 }]}>
      {leftAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={leftAction.label}
          onPress={leftAction.onPress}
          style={({ pressed }) => [styles.action, pressed ? { opacity: opacity.pressed } : null]}
        >
          <Text style={styles.leftActionText}>{leftAction.label}</Text>
        </Pressable>
      ) : onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          accessibilityState={{ disabled: Boolean(backDisabled) }}
          disabled={backDisabled}
          onPress={backDisabled ? undefined : onBack}
          style={({ pressed }) => [styles.back, backDisabled ? styles.backDisabled : null, pressed && !backDisabled ? { opacity: opacity.pressed } : null]}
        >
          <Icon name="back" size={BACK_ICON_SIZE} />
        </Pressable>
      ) : null}
      {title ? (
        <Text accessibilityRole="header" style={[styles.title, hasActions ? styles.titleCenter : null]}>
          {title}
        </Text>
      ) : (
        <View style={styles.spacer} />
      )}
      {rightAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rightAction.label}
          accessibilityState={{ disabled: rightInactive, busy: Boolean(rightAction.busy) }}
          disabled={rightInactive}
          onPress={rightInactive ? undefined : rightAction.onPress}
          style={({ pressed }) => [styles.action, pressed && !rightInactive ? { opacity: opacity.pressed } : null]}
        >
          <View style={styles.actionRow}>
            <Text
              style={[
                styles.rightActionText,
                rightAction.busy ? styles.rightActionBusy : null,
                rightAction.disabled && !rightAction.busy ? styles.rightActionDisabled : null,
              ]}
            >
              {rightAction.label}
            </Text>
            {rightAction.busy ? <PulseDots size={4} count={3} tone="ink" /> : null}
          </View>
        </Pressable>
      ) : (
        (right ?? null)
      )}
    </View>
  );
}
