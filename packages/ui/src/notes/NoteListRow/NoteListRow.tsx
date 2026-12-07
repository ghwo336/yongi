import { Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { NOTE_ROW_CHEVRON, NOTE_ROW_ICON, PRESSED_OPACITY, styles } from "./NoteListRow.styles";

export type NoteListRowProps = {
  icon?: IconName;
  title: string;
  sub: string;
  value?: string;
  /** 마지막 줄: 아래 선 없음. ListGroup 안에서 쓰면 ListGroup이 줄을 긋는다. 그때는 모든 줄에 last를 준다. */
  last?: boolean;
  disabled?: boolean;
  onPress?: () => void;
};

/** 두 줄 행: (아이콘 20), 제목 15 / 600, 아래 회색 13 한 줄(말줄임), 오른쪽 회색 14 값, 꺾쇠. "제목, 아래 글, 값"을 한 번에 읽는다. */
export function NoteListRow({ icon, title, sub, value, last, disabled, onPress }: NoteListRowProps) {
  const pressable = Boolean(onPress) && !disabled;
  return (
    <Pressable
      testID="note-list-row"
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${sub}, ${value}` : `${title}, ${sub}`}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={!pressable}
      onPress={onPress}
      style={({ pressed }) => [styles.row, last ? styles.last : null, pressed ? { opacity: PRESSED_OPACITY } : null]}
    >
      {icon ? <Icon name={icon} size={NOTE_ROW_ICON} /> : null}
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text numberOfLines={1} style={styles.sub}>
          {sub}
        </Text>
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <Icon name="chevron" size={NOTE_ROW_CHEVRON} color="chevron" />
    </Pressable>
  );
}
