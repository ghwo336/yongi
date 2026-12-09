import { Text } from "../../Text";
import { PressableScale } from "../../press";
import type { IconName } from "@yongi/shared";
import type { ColorToken } from "../../tokens";
import { Icon } from "../Icon";
import { size as sizeTokens } from "../../tokens";
import { FONT, HEIGHT, ICON_SIZE, PADDING_H, styles } from "./PillButton.styles";

export type PillButtonProps = {
  label: string;
  kind?: "primary" | "secondary" | "plain" | "dangerSoft";
  size?: "sm" | "md" | "lg";
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  hitSlop?: number;
  /** 화면 읽기 글. 없으면 label (꺼진 버튼이 이유를 같이 읽을 때) */
  accessibilityLabel?: string;
};

const LABEL_STYLE = {
  primary: styles.labelOnInk,
  secondary: styles.labelOnLight,
  plain: styles.labelOnLight,
  dangerSoft: styles.labelDanger,
} as const;
const ICON_COLOR: Record<NonNullable<PillButtonProps["kind"]>, ColorToken> = {
  primary: "bg",
  secondary: "ink",
  plain: "ink",
  dangerSoft: "danger",
};

/** 알약 버튼. 진행 중, 비활성에서는 콜백을 부르지 않는다. sm은 hitSlop으로 터치 영역 44를 채운다. */
export function PillButton({ label, kind = "primary", size = "md", onPress, disabled, busy, icon, hitSlop, accessibilityLabel }: PillButtonProps) {
  const inactive = Boolean(disabled || busy);
  /** 시안 ComponentStates: 비활성은 회색 바탕 + 흐린 글 (진행 중은 그대로) */
  const dimmed = Boolean(disabled && !busy);
  const height = HEIGHT[size];
  const slop = hitSlop ?? Math.max(0, Math.ceil((sizeTokens.touchMin - height) / 2));
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      hitSlop={slop}
      onPress={inactive ? undefined : onPress}
      style={[
        styles.base,
        styles[kind],
        dimmed ? styles.disabled : null,
        { height, borderRadius: height / 2, paddingHorizontal: PADDING_H[size] },
      ]}
    >
      {icon ? <Icon name={icon} size={ICON_SIZE} color={dimmed ? "chevron" : ICON_COLOR[kind]} /> : null}
      <Text style={[styles.label, LABEL_STYLE[kind], dimmed ? styles.labelDisabled : null, { fontSize: FONT[size] }]}>{label}</Text>
    </PressableScale>
  );
}
