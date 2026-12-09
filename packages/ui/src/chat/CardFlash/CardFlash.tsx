import type { ReactNode } from "react";
import { View } from "react-native";
import { useYongiTheme } from "../../base/theme";
import { styles } from "./CardFlash.styles";

export type CardFlashProps = {
  /** 켜면 꽃색 테두리 2가 카드 가장자리에 보인다. 끄는 것은 쓰는 쪽이 1초 뒤에 한다 (동작 줄이기면 켜지 않는다) */
  on: boolean;
  children: ReactNode;
};

/**
 * 카드 하나를 감싸 잠깐 테두리를 보이는 덮개 (DR-93 "확인하러 가기"). 끄고 켜도 카드는 다시 만들어지지 않는다 (감싸는 모양이 늘 같다).
 * 테두리는 읽기에서 빠진다 (꾸밈). 눌림을 가로채지 않는다.
 */
export function CardFlash({ on, children }: CardFlashProps) {
  const theme = useYongiTheme();
  return (
    <View testID="card-flash" style={styles.wrap}>
      {children}
      {on ? <View testID="card-flash-frame" pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.frame, { borderColor: theme.accent }]} /> : null}
    </View>
  );
}
