import { useContext } from "react";
import type { ReactNode } from "react";
import { Platform, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { SHEET_NO_INSET_BOTTOM, styles } from "./Sheet.styles";

export type SheetProps = {
  children: ReactNode;
  onClose: () => void;
};

/**
 * 시트 아래 여백 = 마지막 버튼 아래부터 화면 끝까지 안전 영역 하나 (DR-82, AuditFixes 보드).
 * iOS formSheet `fitToContents`는 안전 영역을 이미 더한다 (시뮬레이터 iPhone 17에서 잰 값, 부품 쪽 0이면 34).
 * 그 밖(Android)은 부품이 `insets.bottom`을 더한다. 안전 영역이 0인 기기는 16.
 */
export function sheetBottomPadding(insetBottom: number, nativeAddsInset: boolean): number {
  if (insetBottom <= 0) return SHEET_NO_INSET_BOTTOM;
  return nativeAddsInset ? 0 : insetBottom;
}

/**
 * 아래에서 올라오는 시트의 안쪽. 라우트 `presentation: formSheet`과 같이 쓴다.
 * 뒤 대화나 상세, 손잡이는 이 부품이 그리지 않는다. 접근성 닫기 동작(두 손가락 Z)이 onClose를 부른다.
 */
export function Sheet({ children, onClose }: SheetProps) {
  const insets = useContext(SafeAreaInsetsContext);
  const paddingBottom = sheetBottomPadding(insets?.bottom ?? 0, Platform.OS === "ios");
  return (
    <View testID="sheet" accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.sheet, { paddingBottom }]}>
      {children}
    </View>
  );
}
