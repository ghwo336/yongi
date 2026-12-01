import type { ReactNode } from "react";
import { View } from "react-native";
import { LG_PADDING, styles } from "./Panel.styles";

export type PanelProps = {
  tone: "surface" | "white";
  children: ReactNode;
  padding?: "md" | "lg";
};

/** 둥근 판. 회색 판(화면 위 묶음)과 흰 판(카드 안쪽). 안의 것이 읽힌다. */
export function Panel({ tone, children, padding = "md" }: PanelProps) {
  return (
    <View testID="panel" style={[tone === "surface" ? styles.surface : styles.white, padding === "lg" ? LG_PADDING : null]}>
      {children}
    </View>
  );
}
