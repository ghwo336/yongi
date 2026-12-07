import { View } from "react-native";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { NOTE_SUMMARY_AVATAR, styles } from "./NoteSummary.styles";

export type NoteSummaryProps = {
  species: Species;
  /** "꽃용이가 아는 호재님" */
  title: string;
  text: string;
  /** "12월 7일에 고침" */
  meta: string;
};

/** 노트 맨 위 한 장 요약 판: 용이 24 + 회색 머리, 본문, 아래 회색 날짜. 누름 없음. 읽는 순서는 머리, 본문, 날짜. */
export function NoteSummary({ species, title, text, meta }: NoteSummaryProps) {
  return (
    <View testID="note-summary" style={styles.card}>
      <View style={styles.head}>
        <YongiAvatar species={species} size={NOTE_SUMMARY_AVATAR} />
        <Text style={styles.title}>{title}</Text>
      </View>
      <Text style={styles.text}>{text}</Text>
      <Text style={styles.meta}>{meta}</Text>
    </View>
  );
}
