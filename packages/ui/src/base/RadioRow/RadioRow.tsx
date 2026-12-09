import { View } from "react-native";
import { Text } from "../../Text";
import { PressableRow } from "../../press";
import { styles } from "./RadioRow.styles";

export type RadioRowProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
};

/** 고르는 한 줄. 묶음(radiogroup)은 쓰는 쪽이 만든다. */
export function RadioRow({ label, selected, onPress, disabled }: RadioRowProps) {
  return (
    <PressableRow
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, selected ? styles.rowSelected : null]}
    >
      <View style={[styles.circle, selected ? styles.circleSelected : null]}>
        {selected ? <View testID="radio-dot" style={styles.dot} /> : null}
      </View>
      <Text style={styles.label}>{label}</Text>
    </PressableRow>
  );
}
