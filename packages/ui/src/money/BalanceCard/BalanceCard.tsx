import { View } from "react-native";
import { Text } from "../../Text";
import { PillButton } from "../../base/PillButton";
import { styles } from "./BalanceCard.styles";

export type BalanceCardProps = {
  label: string;
  amount: string;
  address: string;
  topUpLabel: string;
  copyLabel: string;
  copiedLabel: string;
  copied?: boolean;
  onTopUp: () => void;
  onCopy: () => void;
};

/**
 * 지갑 카드: 라벨, 큰 잔액, 짧은 주소, 버튼 둘. 주소는 읽지 않고 복사 버튼만 안내한다.
 * copied가 true인 동안 복사 알약 글이 copiedLabel이다 (2초 뒤 되돌리는 일은 컨테이너).
 */
export function BalanceCard({ label, amount, address, topUpLabel, copyLabel, copiedLabel, copied, onTopUp, onCopy }: BalanceCardProps) {
  return (
    <View testID="balance-card" style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.amount}>{amount}</Text>
      <Text accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.address}>
        {address}
      </Text>
      <View style={styles.buttons}>
        <View style={styles.slot}>
          <PillButton label={topUpLabel} kind="primary" size="md" onPress={onTopUp} />
        </View>
        <View style={styles.slot}>
          <PillButton label={copied ? copiedLabel : copyLabel} kind="plain" size="md" onPress={onCopy} />
        </View>
      </View>
    </View>
  );
}
