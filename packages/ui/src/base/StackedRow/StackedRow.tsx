import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./StackedRow.styles";

export type StackedRowProps = {
  label: string;
  value: string;
  tone?: "default" | "muted";
  /** 값 뒤에 같은 줄로 붙는 회색 글 (ConnectionSheet "(쓸 때마다 물어봐요)") */
  note?: string;
};

/** ListGroup 안 한 행: 위 작은 회색 이름, 아래 본문 값 (여러 줄 가능). "이름, 값"으로 읽힌다. */
export function StackedRow({ label, value, tone = "default", note }: StackedRowProps) {
  return (
    <View accessible accessibilityLabel={note ? `${label}, ${value} ${note}` : `${label}, ${value}`} style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, tone === "muted" ? styles.valueMuted : null]}>{value}
        {note ? <Text style={styles.note}> {note}</Text> : null}
      </Text>
    </View>
  );
}
