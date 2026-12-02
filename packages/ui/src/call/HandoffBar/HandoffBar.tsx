import { View } from "react-native";
import { Text } from "../../Text";
import { PillButton } from "../../base/PillButton";
import { styles } from "./HandoffBar.styles";

export type HandoffBarProps = {
  label: string;
  button: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
};

/** 통화 카드 아래 띠: 안내 글 + 작은 버튼(36, hitSlop으로 터치 44). 넘기는 중, 넘긴 뒤는 다른 보드 (RefundHandoff, HandoffDone). */
export function HandoffBar({ label, button, onPress, busy, disabled }: HandoffBarProps) {
  return (
    <View testID="handoff-bar" style={styles.bar}>
      <Text style={styles.label}>{label}</Text>
      <PillButton label={button} size="sm" onPress={onPress} busy={busy} disabled={disabled} />
    </View>
  );
}
