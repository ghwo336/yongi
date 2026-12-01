import type { ReactNode } from "react";
import { View } from "react-native";
import { styles } from "./Panel.styles";

export type PanelProps = {
  tone: "surface" | "white";
  children: ReactNode;
  padding?: "md" | "lg";
};

/** 둥근 판. 회색 판(화면 위 묶음)과 흰 판(카드 안쪽). 안의 것이 읽힌다. */
export function Panel({ tone, children }: PanelProps) {
  // padding md, lg 차이는 보드에 없어 같은 값이다 (디자인 요청 대상)
  return (
    <View testID="panel" style={tone === "surface" ? styles.surface : styles.white}>
      {children}
    </View>
  );
}
