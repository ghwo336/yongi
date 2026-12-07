import { Pressable } from "react-native";
import { Text } from "../../Text";
import type { IconName } from "@yongi/shared";
import { Icon } from "../Icon";
import { color } from "../../tokens";
import { resolveColor, useYongiTheme } from "../theme";
import { ICON_SIZE, TOP_BORDER_SLOP, styles } from "./TextButton.styles";

export type TextButtonProps = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  tone?: "muted" | "ink" | "danger" | "accent";
  topBorder?: boolean;
  busy?: boolean;
  disabled?: boolean;
  hitSlop?: number;
};

/** 글자만 있는 버튼. 터치 영역 44. 진행 중, 비활성에서는 콜백을 부르지 않는다. */
export function TextButton({ label, onPress, icon, tone = "muted", topBorder, busy, disabled, hitSlop }: TextButtonProps) {
  const theme = useYongiTheme();
  const inactive = Boolean(disabled || busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      hitSlop={hitSlop ?? (topBorder ? TOP_BORDER_SLOP : undefined)}
      onPress={inactive ? undefined : onPress}
      style={[styles.base, topBorder ? styles.topBorder : null]}
    >
      {icon ? <Icon name={icon} size={ICON_SIZE} color={tone} /> : null}
      <Text style={[styles.baseText, topBorder ? styles.topBorderText : null, { color: disabled && !busy ? color.switchOff : resolveColor(tone, theme) }]}>
        {label}
      </Text>
    </Pressable>
  );
}
