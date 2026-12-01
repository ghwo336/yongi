import { View } from "react-native";
import { Text } from "../../Text";
import type { Species } from "@yongi/shared";
import { YongiAvatar } from "../YongiAvatar";
import { styles } from "./YongiChip.styles";

export type YongiChipProps = {
  text: string;
  species: Species;
};

/** 작은 용이 얼굴(24) + 회색 한마디. 글로 읽힌다 (그림은 장식). */
export function YongiChip({ text, species }: YongiChipProps) {
  return (
    <View style={styles.row}>
      <YongiAvatar species={species} size={24} />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}
