import { Pressable } from "react-native";
import { Text } from "../../Text";
import { HEIGHT, RADIUS, styles } from "./BlockButton.styles";

export type BlockButtonProps = {
  label: string;
  kind?: "primary" | "danger";
  size?: "md" | "sheet";
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
};

/** 넓은 버튼. 글자 16, 600. 진행 중, 비활성에서는 콜백을 부르지 않는다. */
export function BlockButton({ label, kind = "primary", size = "md", onPress, disabled, busy }: BlockButtonProps) {
  const inactive = Boolean(disabled || busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      onPress={inactive ? undefined : onPress}
      style={[styles.base, styles[kind], { height: HEIGHT[size], borderRadius: RADIUS[size] }]}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}
