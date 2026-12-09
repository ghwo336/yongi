import { Text } from "../../Text";
import { PressableScale } from "../../press";
import type { IconName } from "@yongi/shared";
import { IconBox } from "../../base/IconBox";
import { styles } from "./PromptChip.styles";

export type PromptChipProps = {
  icon: IconName;
  text: string;
  onPress: () => void;
};

/** 예시 문장 버튼: 아이콘 상자(흰 36) + 문장. 누르면 문장을 알린다. */
export function PromptChip({ icon, text, onPress }: PromptChipProps) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={text} onPress={onPress} style={styles.chip}>
      <IconBox icon={icon} tone="white" size={36} />
      <Text style={styles.text}>{text}</Text>
    </PressableScale>
  );
}
