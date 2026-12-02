import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { size } from "../../tokens";
import { ROW_SLOP, styles } from "./ShareToggle.styles";

export type ShareToggleProps = {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
};

/** 말해도 되는 정보 하나: 체크 상자 + 이름. 행 전체가 체크 상자 하나로 읽히고 눌린다. */
export function ShareToggle({ label, value, onChange }: ShareToggleProps) {
  const theme = useYongiTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={{ top: ROW_SLOP, bottom: ROW_SLOP }}
      onPress={() => onChange(!value)}
      style={styles.row}
    >
      <View
        testID="share-box"
        style={[styles.box, value ? { backgroundColor: theme.accent, borderColor: theme.accent } : null]}
      >
        {value ? <Icon name="check" size={size.icon[1]} color="bg" strokeWidth={2.2} /> : null}
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}
