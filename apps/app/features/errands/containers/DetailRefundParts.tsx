import { Icon, color, fontFamily, fontFamilyFor, fontSize, size } from "@yongi/ui";
import { Pressable, StyleSheet, Text, View } from "react-native";

/**
 * DetailRefund 보드 (DR-49)의 줄 둘. 값이 `good` 색인 돈 줄(돌려받음)과, 방패 아이콘 + 이름 + 오른쪽 꺾쇠인 영수증 줄.
 * 상세 판 안에서 KvRow, TextButton(topBorder)이 못 하는 모양이라 이 화면 안에서만 쓴다 (packages/ui에 없다: 디자인 세션에 부품 요청).
 */
export function GoodKvRow({ label, value }: { label: string; value: string }) {
  return (
    <View testID="good-kv-row" accessible accessibilityLabel={`${label}, ${value}`} style={styles.kv}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export function ReceiptLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}>
      <Icon name="shield" size={size.icon[2]} color="ink" />
      <Text style={styles.linkText}>{label}</Text>
      <Icon name="chevron" size={size.icon[2]} color="chevron" />
    </Pressable>
  );
}

// 시안 DetailRefund: 돈 줄 14 / 20, 사이 12, 값 600. 영수증 줄 최소 높이 44, 위 선 1, 선 아래 8, 사이 8, 글 14 (줄 사이 10은 판이 둔다)
const styles = StyleSheet.create({
  kv: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  label: { flexShrink: 0, fontFamily, fontSize: fontSize.sub, lineHeight: 20, color: color.muted },
  value: { flexShrink: 1, textAlign: "right", fontFamily: fontFamilyFor("600"), fontSize: fontSize.sub, lineHeight: 20, color: color.good },
  link: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: size.touchMin, paddingTop: 8, borderTopWidth: 1, borderTopColor: color.line },
  linkText: { flexGrow: 1, fontFamily, fontSize: fontSize.sub, color: color.ink },
  pressed: { opacity: 0.6 },
});
