import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import { styles } from "./PhotoTray.styles";

export type PhotoTrayProps = {
  /** PhotoThumb 1~4 */
  children: ReactNode;
  /** 알림 한 줄 (danger). 없으면 줄 자체가 없다 */
  note?: string;
};

/**
 * 입력창 위쪽 미리 보기 줄 (Composer `top` 자리). 알림은 토스트 없이 이 줄 아래 한 줄로만 (하나만 보인다:
 * 실패 > 크기 > 장수 순은 쓰는 쪽이 골라 준다). 알림 글은 나타날 때 한 번 읽는다.
 */
export function PhotoTray({ children, note }: PhotoTrayProps) {
  return (
    <View testID="photo-tray">
      <View testID="photo-tray-row" style={styles.row}>
        {children}
      </View>
      {note ? (
        <Text testID="photo-tray-note" accessibilityLiveRegion="polite" style={styles.note}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}
