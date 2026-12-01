import { View } from "react-native";
import { styles } from "./Divider.styles";

export type DividerProps = {
  inset?: number;
};

/** 가는 가로 줄 (line 색). 장식이라 읽히지 않는다. */
export function Divider({ inset }: DividerProps) {
  return (
    <View
      testID="divider"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.line, inset ? { marginLeft: inset } : null]}
    />
  );
}
