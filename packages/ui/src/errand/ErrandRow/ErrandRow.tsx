import { View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { PressableRow } from "../../press";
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
  /** 환불됐다는 꼬리표 (DR-72, DR-100): 금액 아래 오른쪽, good 글 + goodTint 바탕. 있으면 금액은 muted 취소선이고 상태 글("취소됨")은 뺀다 */
  amountTag?: string;
  onPress: () => void;
};

/** 내역 한 줄: 아이콘 상자, 이름, 설명, 금액, 상태 글자. 못 감이면 금액에 취소선과 회색. "{이름}, {금액}, {상태}"로 읽힌다. */
export function ErrandRow({ icon, title, sub, amount, amountTag, status, struck, onPress }: ErrandRowProps) {
  const label = [title, amount, amountTag ?? status.label].filter(Boolean).join(", ");
  return (
    <PressableRow accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
      <IconBox icon={icon} tone="gray" size={44} />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <View style={styles.right}>
        {amount ? <Text style={[styles.amount, struck || amountTag ? styles.amountStruck : null]}>{amount}</Text> : null}
        {amountTag ? <Text testID="errand-amount-tag" style={styles.amountTag}>{amountTag}</Text> : null}
        {amountTag ? null : <StatusTag label={status.label} tone={status.tone} />}
      </View>
    </PressableRow>
  );
}
