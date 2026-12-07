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
  /** state가 없을 때 쓴다 (true는 "on", false는 "off") */
  connected?: boolean;
  connectedLabel: string;
  connectLabel: string;
  /** 설명 아래 셋째 줄: 등급 글 (12 / 600 회색, 알약 배지 아님, DR-77) */
  access?: string;
  /** 연결됨, 안 됨, 만료. 있으면 connected보다 먼저 본다 */
  state?: "on" | "off" | "expired";
  /** 만료 때 셋째 줄 자리의 빨강 글 (access를 대신한다) */
  expiredLabel?: string;
  /** 만료 때 오른쪽 버튼 글 ("다시 연결"). 없으면 connectLabel */
  reconnectLabel?: string;
  onConnect?: () => void;
  onPress?: () => void;
  busy?: boolean;
};

/** 연결 행: 아이콘 상자, 이름, 설명, 오른쪽 "연결됨" 표시 또는 "연결" 버튼. 연결된 행을 누르면 onPress (끊기 시트). 상태를 글로 읽힌다. */
export function ServiceRow({
  icon,
  name,
  desc,
  connected: connectedProp,
  connectedLabel,
  connectLabel,
  access,
  state,
  expiredLabel,
  reconnectLabel,
  onConnect,
  onPress,
  busy,
}: ServiceRowProps) {
  const kind = state ?? (connectedProp ? "on" : "off");
  const connected = kind === "on";
  const expired = kind === "expired";
  const buttonLabel = expired ? (reconnectLabel ?? connectLabel) : connectLabel;
  const thirdLine = expired && expiredLabel ? expiredLabel : access;
  const content = (
    <>
      <IconBox icon={icon} tone="gray" size={40} />
      <View style={styles.texts}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.desc}>{desc}</Text>
        {thirdLine ? <Text style={expired && expiredLabel ? styles.expired : styles.access}>{thirdLine}</Text> : null}
      </View>
      {connected ? (
        <View style={styles.connected}>
          <Icon name="check" size={size.icon[1]} color="good" strokeWidth={CHECK_STROKE} />
          <Text style={styles.connectedText}>{connectedLabel}</Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[name, expired ? thirdLine : undefined, buttonLabel].filter(Boolean).join(", ")}
          accessibilityState={{ disabled: Boolean(busy), busy: Boolean(busy) }}
          disabled={busy}
          hitSlop={BUTTON_SLOP}
          onPress={onConnect}
          style={({ pressed }) => [styles.button, pressed ? { opacity: 0.6 } : null]}
        >
          <Text style={styles.buttonText}>{buttonLabel}</Text>
        </Pressable>
      )}
    </>
  );
  if (connected && onPress) {
    return (
      <Pressable
        testID="service-row"
        accessibilityRole="button"
        accessibilityLabel={[name, desc, access, connectedLabel].filter(Boolean).join(", ")}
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
