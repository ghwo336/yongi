import { Pressable } from "react-native";
import { Text } from "../../Text";
import type { IconName } from "@yongi/shared";
import { Icon } from "../Icon";
import { color, opacity } from "../../tokens";
import { resolveColor, useYongiTheme } from "../theme";
import { COMPACT_SLOP, ICON_SIZE, TOP_BORDER_SLOP, styles } from "./TextButton.styles";

export type TextButtonProps = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  tone?: "muted" | "ink" | "danger" | "accent";
  topBorder?: boolean;
  busy?: boolean;
  disabled?: boolean;
  hitSlop?: number;
  /** compact: 카드 안에서 쓰는 작은 모양 (높이 36, 글 13/600). 터치 영역은 hitSlop으로 44를 채운다. */
  size?: "md" | "compact";
  /** 15/600 (md 크기에서만): 상세 맨 아래 "매물 내리기" (DR-112, MarketWithdrawStates 보드) */
  strong?: boolean;
};

/** 글자만 있는 버튼. 터치 영역 44. 진행 중, 비활성에서는 콜백을 부르지 않는다. */
export function TextButton({ label, onPress, icon, tone = "muted", topBorder, busy, disabled, hitSlop, size = "md", strong }: TextButtonProps) {
  const theme = useYongiTheme();
  const inactive = Boolean(disabled || busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      hitSlop={hitSlop ?? (topBorder ? TOP_BORDER_SLOP : size === "compact" ? COMPACT_SLOP : undefined)}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [styles.base, size === "compact" ? styles.compact : null, topBorder ? styles.topBorder : null, pressed && !inactive ? { opacity: opacity.pressed } : null]}
    >
      {icon ? <Icon name={icon} size={ICON_SIZE} color={tone} /> : null}
      <Text style={[styles.baseText, size === "compact" ? styles.compactText : null, strong && size === "md" ? styles.strongText : null, topBorder ? styles.topBorderText : null, { color: disabled && !busy ? color.switchOff : resolveColor(tone, theme) }]}>
        {label}
      </Text>
    </Pressable>
  );
}
