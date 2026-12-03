import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./TxRow.styles";

export type TxRowProps = {
  title: string;
  at: string;
  amount: string;
  direction: "in" | "out";
  /** 읽기 글의 방향 낱말 (들어옴, 나감). 글은 props로 받는다. */
  directionLabels?: { in: string; out: string };
};

/** 돈 흐름 한 줄: 이름, 시간, 오른쪽 금액. 들어옴은 good 색, 나감은 ink. 부호는 쓰는 쪽이 금액 글에 붙인다. 읽기는 "이름, 시간, 금액 나감". */
export function TxRow({ title, at, amount, direction, directionLabels }: TxRowProps) {
  return (
    <View testID="tx-row" accessible accessibilityLabel={`${title}, ${at}, ${directionLabels ? `${amount} ${directionLabels[direction]}` : amount}`} style={styles.row}>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.at}>{at}</Text>
      </View>
      <Text style={[styles.amount, direction === "in" ? styles.in : styles.out]}>{amount}</Text>
    </View>
  );
}
