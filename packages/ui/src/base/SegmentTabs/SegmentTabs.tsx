import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./SegmentTabs.styles";

export type SegmentTabsProps = {
  items: { key: string; label: string }[];
  active: string;
  onChange: (key: string) => void;
};

/** 글자 탭과 지금 탭 밑줄. */
export function SegmentTabs({ items, active, onChange }: SegmentTabsProps) {
  return (
    <View testID="segment-tabs" accessibilityRole="tablist" style={styles.strip}>
      {items.map((item) => {
        const selected = item.key === active;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(item.key)}
            style={[styles.tab, selected ? styles.tabActive : null]}
          >
            <Text style={[styles.label, selected ? styles.labelActive : null]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
