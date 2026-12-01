import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./StackedRow.styles";

export type StackedRowProps = {
  label: string;
  value: string;
  tone?: "default" | "muted";
};

/** ListGroup 안 한 행: 위 작은 회색 이름, 아래 본문 값 (여러 줄 가능). "이름, 값"으로 읽힌다. */
export function StackedRow({ label, value, tone = "default" }: StackedRowProps) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, tone === "muted" ? styles.valueMuted : null]}>{value}</Text>
    </View>
  );
}
