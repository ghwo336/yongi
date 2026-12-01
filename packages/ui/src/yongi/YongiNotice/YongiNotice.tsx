import { View } from "react-native";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { PillButton } from "../../base/PillButton";
import { TextButton } from "../../base/TextButton";
import { YongiAvatar } from "../YongiAvatar";
import { AVATAR, styles } from "./YongiNotice.styles";

export type YongiNoticeProps = {
  species: Species;
  title: string;
  desc?: string;
  action?: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
  secondary?: { label: string; onPress: () => void; disabled?: boolean };
  framed?: boolean;
  dim?: boolean;
};

/** 가운데 안내: 용이, 제목, 설명, 버튼 하나. 빈 상태(회색 원)와 멈춤 안내(테두리, 흐린 용이)에 쓴다. */
export function YongiNotice({ species, title, desc, action, secondary, framed, dim }: YongiNoticeProps) {
  return (
    <View testID="yongi-notice" style={[styles.column, framed ? styles.columnFramed : null]}>
      <YongiAvatar
        species={species}
        size={framed ? AVATAR.framed : AVATAR.empty}
        backdrop={framed ? "none" : "surface"}
        dim={dim}
      />
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {desc ? <Text style={styles.desc}>{desc}</Text> : null}
      {action ? (
        <View style={framed ? styles.actionFramed : styles.action}>
          <PillButton
            label={action.label}
            kind="primary"
            size="md"
            onPress={action.onPress}
            busy={action.busy}
            disabled={action.disabled}
          />
        </View>
      ) : null}
      {secondary ? (
        <View style={styles.secondary}>
          <TextButton label={secondary.label} tone="muted" onPress={secondary.onPress} disabled={secondary.disabled} />
        </View>
      ) : null}
    </View>
  );
}
