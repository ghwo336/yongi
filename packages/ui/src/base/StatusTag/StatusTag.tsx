import { Text } from "react-native";
import { useYongiTheme } from "../theme";
import { styles } from "./StatusTag.styles";

export type StatusTagProps = {
  label: string;
  tone: "muted" | "danger" | "accent";
};

/** 행 오른쪽 작은 상태 글자. 글과 색은 받은 대로. */
export function StatusTag({ label, tone }: StatusTagProps) {
  const theme = useYongiTheme();
  return <Text style={[styles.tag, tone === "accent" ? { color: theme.accent } : styles[tone]]}>{label}</Text>;
}
