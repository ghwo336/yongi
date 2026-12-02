import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import { LINK_SLOP, styles } from "./EndedServiceRow.styles";

export type EndedServiceRowProps = {
  text: string;
  renewLabel: string;
  onRenew: () => void;
};

/** 끝난 서비스 한 줄과 "다시 받기". 버튼 높이 32라 hitSlop으로 44를 채운다. */
export function EndedServiceRow({ text, renewLabel, onRenew }: EndedServiceRowProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.text}>{text}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={renewLabel}
        hitSlop={LINK_SLOP}
        onPress={onRenew}
        style={styles.link}
      >
        <Text style={styles.linkText}>{renewLabel}</Text>
      </Pressable>
    </View>
  );
}
