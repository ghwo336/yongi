import { Pressable } from "react-native";
import { Text } from "../../Text";
import type { UiIconName } from "../Icon/Icon.paths";
import { size } from "../../tokens";
import { Icon } from "../Icon";
import { useYongiTheme } from "../theme";
import { styles } from "./MenuRow.styles";

export type MenuRowProps = {
  icon: UiIconName;
  label: string;
  value?: string;
  valueTone?: "muted" | "accent";
  tone?: "default" | "danger";
  chevron?: boolean;
  disabled?: boolean;
  onPress?: () => void;
};

/** 아이콘(상자 없음), 이름, 오른쪽 값, 꺾쇠. ListGroup 안에서 쓴다. 라벨은 "이름, 값". */
export function MenuRow({ icon, label, value, valueTone = "muted", tone = "default", chevron = true, disabled, onPress }: MenuRowProps) {
  const theme = useYongiTheme();
  const danger = tone === "danger";
  const pressable = Boolean(onPress) && !disabled;
  return (
    <Pressable
      accessibilityRole={pressable ? "button" : "text"}
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={!pressable}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? { opacity: 0.6 } : null]}
    >
      <Icon name={icon} size={size.icon[4]} color={danger ? "danger" : "ink"} />
      <Text style={[styles.label, danger ? styles.labelDanger : null]}>{label}</Text>
      {value ? (
        <Text style={[styles.value, valueTone === "accent" ? { color: theme.accent } : null]}>{value}</Text>
      ) : null}
      {chevron ? <Icon name="chevron" size={size.icon[2]} color="chevron" /> : null}
    </Pressable>
  );
}
