import { Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { IconBox } from "../../base/IconBox";
import { size } from "../../tokens";
import { BUTTON_SLOP, CHECK_STROKE, styles } from "./ServiceRow.styles";

export type ServiceRowProps = {
  icon: IconName;
  name: string;
  desc: string;
  connected: boolean;
  connectedLabel: string;
  connectLabel: string;
  onConnect?: () => void;
  onPress?: () => void;
  busy?: boolean;
};

/** 연결 행: 아이콘 상자, 이름, 설명, 오른쪽 "연결됨" 표시 또는 "연결" 버튼. 연결된 행을 누르면 onPress (끊기 시트). 상태를 글로 읽힌다. */
export function ServiceRow({ icon, name, desc, connected, connectedLabel, connectLabel, onConnect, onPress, busy }: ServiceRowProps) {
  const content = (
    <>
      <IconBox icon={icon} tone="gray" size={40} />
      <View style={styles.texts}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.desc}>{desc}</Text>
      </View>
      {connected ? (
        <View style={styles.connected}>
          <Icon name="check" size={size.icon[1]} color="good" strokeWidth={CHECK_STROKE} />
          <Text style={styles.connectedText}>{connectedLabel}</Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${connectLabel}`}
          accessibilityState={{ disabled: Boolean(busy), busy: Boolean(busy) }}
          disabled={busy}
          hitSlop={BUTTON_SLOP}
          onPress={onConnect}
          style={({ pressed }) => [styles.button, pressed ? { opacity: 0.6 } : null]}
        >
          <Text style={styles.buttonText}>{connectLabel}</Text>
        </Pressable>
      )}
    </>
  );
  if (connected && onPress) {
    return (
      <Pressable
        testID="service-row"
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${desc}, ${connectedLabel}`}
        onPress={onPress}
        style={styles.row}
      >
        {content}
      </Pressable>
    );
  }
  return (
    <View testID="service-row" style={styles.row}>
      {content}
    </View>
  );
}
