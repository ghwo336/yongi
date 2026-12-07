import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./QuickAmountChips.styles";

export type QuickAmountChipsProps = {
  items: { label: string; add: bigint }[];
  onAdd: (v: bigint) => void;
};

/** 금액 더하기 알약들. 더할 값은 bigint 그대로 콜백에 주고, 더하는 일은 쓰는 쪽이 한다. */
export function QuickAmountChips({ items, onAdd }: QuickAmountChipsProps) {
  return (
    <View testID="quick-amount-chips" style={styles.row}>
      {items.map((item, index) => (
        <Pressable
          key={`${index}-${item.label}`}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          onPress={() => onAdd(item.add)}
          style={({ pressed }) => [styles.chip, pressed ? { opacity: 0.6 } : null]}
        >
          <Text style={styles.label}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
