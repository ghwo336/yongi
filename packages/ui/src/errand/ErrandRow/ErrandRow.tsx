import { Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { IconBox } from "../../base/IconBox";
import { StatusTag } from "../../base/StatusTag";
import { styles } from "./ErrandRow.styles";

export type ErrandRowProps = {
  icon: IconName;
  title: string;
  sub: string;
  amount?: string;
  status: { label: string; tone: "muted" | "danger" | "accent" };
  struck?: boolean;
  onPress: () => void;
};

/** 내역 한 줄: 아이콘 상자, 이름, 설명, 금액, 상태 글자. 못 감이면 금액에 취소선과 회색. "{이름}, {금액}, {상태}"로 읽힌다. */
export function ErrandRow({ icon, title, sub, amount, status, struck, onPress }: ErrandRowProps) {
  const label = [title, amount, status.label].filter(Boolean).join(", ");
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, pressed ? { opacity: 0.6 } : null]}>
      <IconBox icon={icon} tone="gray" size={44} />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <View style={styles.right}>
        {amount ? <Text style={[styles.amount, struck ? styles.amountStruck : null]}>{amount}</Text> : null}
        <StatusTag label={status.label} tone={status.tone} />
      </View>
    </Pressable>
  );
}
