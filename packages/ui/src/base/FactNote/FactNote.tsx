import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../Icon";
import { FONT, GAP, ICON_SIZE, MULTI_GAP, MULTI_ICON, styles } from "./FactNote.styles";

export type FactNoteProps = {
  text: string;
  icon?: "shield" | "info" | "phone" | "bell" | "check" | "lock";
  tone?: "muted" | "ink";
  size?: 12 | 13;
  /** 여러 줄 설명 (Wallet, Alerts 보드): 줄 높이 18, 아이콘 14, 아이콘과 글 사이 8, 아이콘은 첫 줄에 맞춘다. 한 줄 안내는 기본 모양. */
  multiline?: boolean;
  /** 두 줄로 넘어갈 수 있는 짧은 안내 (12 글만): 줄 높이 17, 아이콘 13은 첫 줄에 맞추고 사이는 기본 6 (DevAnswers1210). multiline이 우선 */
  wrap?: boolean;
  /** 가로 맞춤 (DR-31, Start 보드). "center"면 아이콘과 글이 가운데로 모이고 글도 가운데 맞춤. 기본 start. */
  align?: "start" | "center";
};

/** 작은 아이콘(없을 수 있음) + 한 줄. 어떤 아이콘을 줄지는 쓰는 쪽이 정한다. 아이콘은 장식, 글만 읽는다. */
export function FactNote({ text, icon, tone = "muted", size = 12, multiline, wrap, align = "start" }: FactNoteProps) {
  const wrapped = wrap === true && !multiline;
  return (
    <View style={[styles.row, multiline ? styles.rowMulti : null, wrapped ? styles.rowWrap : null, align === "center" ? styles.rowCenter : null, { gap: multiline ? MULTI_GAP : GAP[size] }]}>
      {icon ? (
        <View style={multiline ? styles.iconFirstLine : wrapped ? styles.iconWrapFirstLine : null}>
          <Icon name={icon} size={multiline ? MULTI_ICON : ICON_SIZE[size]} color={tone} />
        </View>
      ) : null}
      <Text style={[styles.text, { fontSize: FONT[size] }, multiline ? styles.multiText : null, wrapped ? styles.wrapText : null, align === "center" ? styles.textCenter : null, styles[tone]]}>{text}</Text>
    </View>
  );
}
