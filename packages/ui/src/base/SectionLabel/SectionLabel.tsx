import { Text } from "react-native";
import { styles } from "./SectionLabel.styles";

export type SectionLabelProps = {
  text: string;
  tone?: "muted" | "ink";
};

/** 목록 사이 작은 제목. 대문자 변환, 자간 넓히기 없음. */
export function SectionLabel({ text, tone = "muted" }: SectionLabelProps) {
  return (
    <Text accessibilityRole="header" style={tone === "ink" ? styles.ink : styles.muted}>
      {text}
    </Text>
  );
}
