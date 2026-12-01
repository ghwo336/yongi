import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./TabTitle.styles";

export type TabTitleProps = {
  title: string;
  right?: ReactNode;
};

/** 탭 화면 맨 위 큰 제목과 오른쪽 자리 ("모두 멈추기" 같은 작은 버튼). */
export function TabTitle({ title, right }: TabTitleProps) {
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {right ?? null}
    </View>
  );
}
