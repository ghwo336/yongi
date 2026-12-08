import { View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { ALERT_STROKE, CHECK_ICON, CHECK_STROKE, ICON, styles } from "./ServiceHeader.styles";

export type ServiceHeaderProps = {
  icon: IconName;
  name: string;
  account?: string;
  state: "on" | "expired";
  /** "연결됨" 또는 "만료" */
  statusLabel: string;
};

/** 시트 맨 위 서비스 머리. 이름은 header, 상태는 글로 읽힌다. */
export function ServiceHeader({ icon, name, account, state, statusLabel }: ServiceHeaderProps) {
  const on = state === "on";
  return (
    <View testID="service-header" style={styles.row}>
      <View testID="service-header-box" style={styles.box}>
        <Icon name={icon} size={ICON} color="ink" />
      </View>
      <View style={styles.texts}>
        <Text accessibilityRole="header" style={styles.name}>
          {name}
        </Text>
        <View testID="service-header-sub" accessible accessibilityLabel={[account, statusLabel].filter(Boolean).join(", ")} style={styles.sub}>
          {account ? <Text style={styles.account}>{`${account} ·`}</Text> : null}
          <View style={styles.status}>
            {on ? (
              <Icon name="check" size={CHECK_ICON} color="good" strokeWidth={CHECK_STROKE} />
            ) : (
              <Icon name="alert" size={CHECK_ICON} color="danger" strokeWidth={ALERT_STROKE} />
            )}
            <Text style={on ? styles.statusOn : styles.statusExpired}>{statusLabel}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
