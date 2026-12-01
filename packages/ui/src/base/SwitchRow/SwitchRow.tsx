import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { SwitchTrack } from "../Switch/SwitchTrack";
import { styles } from "./SwitchRow.styles";

export type SwitchRowProps = {
  title: string;
  desc?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
};

/** 제목, 설명, 오른쪽 스위치 한 행. 행 전체가 스위치 하나로 읽힌다. */
export function SwitchRow({ title, desc, value, onChange, disabled }: SwitchRowProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={desc ? `${title}, ${desc}` : title}
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={styles.row}
    >
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {desc ? <Text style={styles.desc}>{desc}</Text> : null}
      </View>
      <SwitchTrack value={value} disabled={disabled} />
    </Pressable>
  );
}
