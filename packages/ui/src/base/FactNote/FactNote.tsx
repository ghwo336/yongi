import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../Icon";
import { FONT, GAP, ICON_SIZE, styles } from "./FactNote.styles";

export type FactNoteProps = {
  text: string;
  icon?: "shield" | "info" | "phone" | "bell" | "check" | "lock";
  tone?: "muted" | "ink";
  size?: 12 | 13;
};

/** 작은 아이콘(없을 수 있음) + 한 줄. 어떤 아이콘을 줄지는 쓰는 쪽이 정한다. 아이콘은 장식, 글만 읽는다. */
export function FactNote({ text, icon, tone = "muted", size = 12 }: FactNoteProps) {
  return (
    <View style={[styles.row, { gap: GAP[size] }]}>
      {icon ? <Icon name={icon} size={ICON_SIZE[size]} color={tone} /> : null}
      <Text style={[styles.text, { fontSize: FONT[size] }, styles[tone]]}>{text}</Text>
    </View>
  );
}
