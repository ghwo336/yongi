import { View } from "react-native";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { YongiAvatar } from "../YongiAvatar";
import { styles } from "./YongiProfile.styles";

export type YongiProfileProps = {
  species: Species;
  name: string;
  line: string;
};

/**
 * 나 화면 위쪽: 큰 용이(종 색 연한 원), 이름(header), 한 줄.
 * 보드 그림 84 / 원 112 (Me 보드)를 그대로 쓴다.
 */
export function YongiProfile({ species, name, line }: YongiProfileProps) {
  return (
    <View style={styles.column}>
      <YongiAvatar species={species} size={84} backdrop="tint" />
      <Text accessibilityRole="header" style={styles.name}>
        {name}
      </Text>
      <Text style={styles.line}>{line}</Text>
    </View>
  );
}
