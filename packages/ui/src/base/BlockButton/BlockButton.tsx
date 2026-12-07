import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { DOT_OPACITY, HEIGHT, RADIUS, styles } from "./BlockButton.styles";

export type BlockButtonProps = {
  label: string;
  kind?: "primary" | "danger";
  size?: "md" | "sheet";
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
};

/**
 * 넓은 버튼. 글자 16, 600. 진행 중, 비활성에서는 콜백을 부르지 않는다.
 * 시안 ComponentStates: 비활성은 회색 바탕에 흐린 글, 진행 중은 바탕 그대로에 글 0.7과 점 3개, 누름은 투명도 0.6.
 */
export function BlockButton({ label, kind = "primary", size = "md", onPress, disabled, busy }: BlockButtonProps) {
  const inactive = Boolean(disabled || busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        styles[kind],
        disabled && !busy ? styles.disabled : null,
        pressed && !inactive ? styles.pressed : null,
        { height: HEIGHT[size], borderRadius: RADIUS[size] },
      ]}
    >
      <Text style={[styles.label, disabled && !busy ? styles.labelDisabled : null, busy ? styles.labelBusy : null]}>{label}</Text>
      {busy ? (
        <View style={styles.dots}>
          {DOT_OPACITY.map((opacity) => (
            <View key={opacity} testID="block-dot" style={[styles.dot, { opacity }]} />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}
