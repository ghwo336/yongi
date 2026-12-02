import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { IconBox } from "../../base/IconBox";
import { size } from "../../tokens";
import { PRESSED_OPACITY, styles } from "./OptionRow.styles";

export type OptionRowProps = {
  icon?: IconName;
  title?: string;
  sub?: string;
  strong?: string;
  children?: ReactNode;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
};

/** 고를 수 있는 한 행. 아이콘 상자, 이름, 부가 설명, 굵은 줄, 오른쪽 꺾쇠. 안에 TrainLeg 같은 children을 넣을 수 있다. 줄 사이 Divider는 쓰는 쪽이. */
export function OptionRow({ icon, title, sub, strong, children, onPress, busy, disabled, accessibilityLabel }: OptionRowProps) {
  const inactive = Boolean(busy || disabled);
  const hasTexts = Boolean(title || sub || strong);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.row, hasTexts ? null : styles.rowChildrenOnly, pressed ? { opacity: PRESSED_OPACITY } : null]}
    >
      {icon ? <IconBox icon={icon} tone="gray" size={44} /> : null}
      {hasTexts ? (
        <View style={styles.texts}>
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          {strong ? <Text style={styles.strong}>{strong}</Text> : null}
        </View>
      ) : null}
      {/* 행 라벨이 전체를 읽으므로 안의 부품은 따로 읽지 않는다 */}
      {children ? (
        <View style={styles.children} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {children}
        </View>
      ) : null}
      <Icon name="chevron" size={size.icon[2]} color="chevron" />
    </Pressable>
  );
}
