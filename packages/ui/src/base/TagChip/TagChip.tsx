import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./TagChip.styles";

export type TagChipProps = {
  label: string;
};

/** 작은 회색 알약 글 (12, 600, 높이 26). 누름 없음. */
export function TagChip({ label }: TagChipProps) {
  return (
    <View testID="tag-chip" style={styles.chip}>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}
