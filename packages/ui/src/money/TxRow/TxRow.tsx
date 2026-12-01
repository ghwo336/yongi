import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./TxRow.styles";

export type TxRowProps = {
  title: string;
  at: string;
  amount: string;
  direction: "in" | "out";
};

/** 돈 흐름 한 줄: 이름, 시간, 오른쪽 금액. 들어옴은 good 색, 나감은 ink. 부호는 쓰는 쪽이 금액 글에 붙인다. */
export function TxRow({ title, at, amount, direction }: TxRowProps) {
  return (
    <View testID="tx-row" accessible accessibilityLabel={`${title}, ${at}, ${amount}`} style={styles.row}>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.at}>{at}</Text>
      </View>
      <Text style={[styles.amount, direction === "in" ? styles.in : styles.out]}>{amount}</Text>
    </View>
  );
}
