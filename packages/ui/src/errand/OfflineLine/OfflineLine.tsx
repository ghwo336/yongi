import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { styles } from "./OfflineLine.styles";

export type OfflineLineProps = { text: string };

/**
 * 끊긴 진행 카드 안 한 줄 (OfflineLiveCard 보드, DR-50/51): 끊김 아이콘 + 글, surface 바탕 둥근 줄.
 * 아이콘은 장식이고 글만 읽는다. 어떤 글을 넣을지는 쓰는 쪽이 정한다.
 */
export function OfflineLine({ text }: OfflineLineProps) {
  return (
    <View testID="offline-line" style={styles.row}>
      <Icon name="offline" size={16} color="muted" />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}
