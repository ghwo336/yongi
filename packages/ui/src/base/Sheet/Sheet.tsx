import type { ReactNode } from "react";
import { View } from "react-native";
import { styles } from "./Sheet.styles";

export type SheetProps = {
  children: ReactNode;
  onClose: () => void;
};

/**
 * 아래에서 올라오는 시트의 안쪽. 라우트 `presentation: formSheet`과 같이 쓴다.
 * 뒤 대화나 상세, 손잡이는 이 부품이 그리지 않는다. 접근성 닫기 동작(두 손가락 Z)이 onClose를 부른다.
 */
export function Sheet({ children, onClose }: SheetProps) {
  return (
    <View testID="sheet" accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.sheet}>
      {children}
    </View>
  );
}
