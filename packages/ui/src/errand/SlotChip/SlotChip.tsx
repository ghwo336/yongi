import { Pressable } from "react-native";
import { Text } from "../../Text";
import { styles } from "./SlotChip.styles";

export type SlotChipProps = {
  /** 서버가 쓴 시각 글 ("7:00") */
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/**
 * 시간대 하나를 고르는 알약 (ReserveDetail 보드). 묶음(radiogroup)은 쓰는 쪽이 만든다. 시각 글은 이 부품이 만들지 않는다.
 */
export function SlotChip({ label, selected, disabled, onPress }: SlotChipProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, selected ? styles.chipSelected : styles.chipIdle]}
    >
      <Text style={[styles.label, selected ? styles.labelSelected : disabled ? styles.labelDisabled : null]}>{label}</Text>
    </Pressable>
  );
}
