import { StyleSheet } from "react-native";
import { Text } from "../../Text";
import { color, fontSize } from "../../tokens";
import { weight } from "../../typography";

/**
 * 진행 카드 오른쪽 꼬리표 "멈춤" (OfflineLiveCard 보드, DR-50/51): surface 바탕 알약, 12 / 600 muted.
 * 끊겨서 버튼이 비활성인 진행 카드가 점과 시간 대신 이것을 보인다.
 */
export function LiveCardTag({ label }: { label: string }) {
  return <Text style={styles.tag}>{label}</Text>;
}

const styles = StyleSheet.create({
  // 보드 값: padding 3 9, 모서리 11 (알약)
  tag: { overflow: "hidden", paddingVertical: 3, paddingHorizontal: 9, borderRadius: 11, backgroundColor: color.surface, fontSize: fontSize.small, fontWeight: weight.semibold, color: color.muted },
});
