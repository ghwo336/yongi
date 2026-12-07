import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./SegmentTabs.styles";

export type SegmentTabsProps = {
  items: { key: string; label: string }[];
  active: string;
  onChange: (key: string) => void;
  /** 화면 가장자리에 놓일 때 (시안 Errands): 밑줄은 화면 끝까지, 탭은 안쪽 20, 위 6. 없으면 부모 여백 안에 (시안 MyMarket). */
  edge?: boolean;
};

/** 글자 탭과 지금 탭 밑줄. */
export function SegmentTabs({ items, active, onChange, edge = false }: SegmentTabsProps) {
  return (
    <View testID="segment-tabs" accessibilityRole="tablist" style={[styles.strip, edge ? styles.stripEdge : null]}>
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
