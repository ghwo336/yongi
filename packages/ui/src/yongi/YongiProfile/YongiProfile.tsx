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
 * 보드는 그림 84 / 원 112인데 YongiAvatar 크기 목록에 84가 없어 88 / 120을 쓴다 (디자인 요청 대상).
 */
export function YongiProfile({ species, name, line }: YongiProfileProps) {
  return (
    <View style={styles.column}>
      <YongiAvatar species={species} size={88} backdrop="tint" />
      <Text accessibilityRole="header" style={styles.name}>
        {name}
      </Text>
      <Text style={styles.line}>{line}</Text>
    </View>
  );
}
