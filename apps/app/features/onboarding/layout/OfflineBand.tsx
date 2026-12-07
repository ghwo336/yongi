import { Icon, color, fontSize } from "@yongi/ui";
import { useContext } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { useEffect } from "react";

/**
 * LoginOffline 보드(DR-53)의 화면 맨 위 검정 띠: 가장자리까지, 높이 40 (위 안전 영역은 그 위에 더한다), 가운데, 글 13 / 600, 아이콘 16, 사이 8.
 * Banner 부품(모서리 14, 안쪽 10 x 14, 왼쪽부터)과 모양이 달라 임시로 앱에 둔다 (보고에 적었다: Banner 변형 요청).
 */
export function OfflineBand({ text }: { text: string }) {
  const insets = useContext(SafeAreaInsetsContext);
  useEffect(() => {
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return (
    <View testID="offline-band" role="status" accessibilityLiveRegion="polite" style={[styles.band, { paddingTop: insets?.top ?? 0, height: 40 + (insets?.top ?? 0) }]}>
      <Icon name="offline" size={16} color="bg" />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

// DR-34: 임시. Banner에 띠 모양이 생기면 이 파일은 없어진다 (시안 LoginOffline 값 그대로).
const styles = StyleSheet.create({
  band: { position: "absolute", left: 0, right: 0, top: 0, zIndex: 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: color.ink },
  text: { fontSize: fontSize.sub2, fontWeight: "600", color: color.bg },
});
