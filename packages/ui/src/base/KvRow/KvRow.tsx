import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../theme";
import { ACTION_SLOP, styles } from "./KvRow.styles";

export type KvRowProps = {
  label: string;
  value: string;
  tone?: "default" | "strong" | "danger" | "accent";
  size?: "md" | "lg";
  action?: { label: string; onPress: () => void };
};

/** 왼쪽 이름, 오른쪽 값 한 줄. 값은 쓰는 쪽이 만든 글이고 이 부품은 숫자를 모른다. */
export function KvRow({ label, value, tone = "default", size = "md", action }: KvRowProps) {
  const theme = useYongiTheme();
  const large = size === "lg";
  const valueStyle = [
    large ? styles.valueLg : styles.valueMd,
    tone === "strong" ? styles.strong : null,
    tone === "danger" ? styles.danger : null,
    tone === "accent" ? { color: theme.accent } : null,
  ];
  const pair = (
    <View style={styles.group}>
      <Text style={large ? styles.labelLg : styles.labelMd}>{label}</Text>
      <Text style={valueStyle}>{value}</Text>
    </View>
  );
  if (!action) {
    return (
      <View
        testID="kv-row"
        accessible
        accessibilityLabel={`${label}, ${value}`}
        style={[styles.row, large ? styles.rowLg : styles.rowMd]}
      >
        {pair}
      </View>
    );
  }
  return (
    <View testID="kv-row" style={[styles.row, large ? styles.rowLg : styles.rowMd]}>
      <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.group}>
        <Text style={large ? styles.labelLg : styles.labelMd}>{label}</Text>
        <Text style={valueStyle}>{value}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={action.label}
        hitSlop={ACTION_SLOP}
        onPress={action.onPress}
        style={styles.actionBox}
      >
        <Text style={styles.action}>{action.label}</Text>
      </Pressable>
    </View>
  );
}
