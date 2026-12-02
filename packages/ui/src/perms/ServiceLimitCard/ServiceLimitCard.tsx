import { Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { IconBox } from "../../base/IconBox";
import { Switch } from "../../base/Switch";
import { UsageBar } from "../UsageBar";
import { styles } from "./ServiceLimitCard.styles";

export type ServiceLimitCardProps = {
  icon: IconName;
  name: string;
  until: string;
  enabled: boolean;
  usage?: { usedLabel: string; limitLabel: string; ratio: number };
  memo?: string;
  dim?: boolean;
  onToggle: (v: boolean) => void;
  onPress: () => void;
  toggleBusy?: boolean;
  switchLabel: string;
};

/** 서비스 한도 카드: 아이콘, 이름, 기간, 스위치, 사용 막대, 메모. 흐림(멈춤)이면 스위치 끔, 막대와 메모 없음. 카드는 버튼, 안의 스위치는 따로. */
export function ServiceLimitCard({
  icon,
  name,
  until,
  enabled,
  usage,
  memo,
  dim,
  onToggle,
  onPress,
  toggleBusy,
  switchLabel,
}: ServiceLimitCardProps) {
  return (
    <Pressable
      testID="service-limit-card"
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${until}`}
      onPress={onPress}
      style={[styles.card, dim ? styles.cardDim : null]}
    >
      <View style={styles.head}>
        <IconBox icon={icon} tone="white" size={40} />
        <View style={styles.texts}>
          <Text style={[styles.name, dim ? styles.nameDim : null]}>{name}</Text>
          <Text style={styles.until}>{until}</Text>
        </View>
        <Switch value={dim ? false : enabled} onChange={onToggle} busy={toggleBusy} label={switchLabel} />
      </View>
      {dim ? null : (
        <View style={styles.body}>
          {usage ? <UsageBar {...usage} /> : null}
          {memo ? <Text style={styles.memo}>{memo}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}
