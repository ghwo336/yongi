import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { useYongiTheme } from "../../base/theme";
import { SHIELD, SHIELD_STROKE, styles } from "./ReceiptHeader.styles";

export type ReceiptHeaderProps = {
  label: string;
  amount: string;
  sub: string;
  kind?: "pay" | "refund";
};

/** 영수증 머리: 방패와 라벨, 큰 금액, 무엇에 쓴 돈. 금액이 제목으로 읽힌다. 환불은 금액이 good 색. */
export function ReceiptHeader({ label, amount, sub, kind = "pay" }: ReceiptHeaderProps) {
  const theme = useYongiTheme();
  return (
    <View testID="receipt-header" style={styles.column}>
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.disc, { backgroundColor: theme.accentTint }]}
      >
        <Icon name="shield" size={SHIELD} color="accent" strokeWidth={SHIELD_STROKE} />
      </View>
      <Text style={styles.label}>{label}</Text>
      <Text accessibilityRole="header" style={[styles.amount, kind === "refund" ? styles.amountRefund : null]}>
        {amount}
      </Text>
      <Text style={styles.sub}>{sub}</Text>
    </View>
  );
}
