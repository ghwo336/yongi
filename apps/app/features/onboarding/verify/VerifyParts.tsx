// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 파일은 없어진다 (시안 보드 값 그대로).
import { Icon, color, fontFamily, fontFamilyFor, fontSize, radius, useYongiTheme } from "@yongi/ui";
import type { IconName } from "@yongi/shared";
import { StyleSheet, Text, View } from "react-native";

/** VerifyWait, VerifyTaken, VerifyExpired 보드의 큰 원 (72) 안 아이콘 (34, 선 1.7). tone은 대기=용이 색 바탕, 실패=회색 바탕. */
export function IconCircle({ icon, tone }: { icon: IconName; tone: "accent" | "gray" }) {
  const theme = useYongiTheme();
  return (
    <View
      testID="icon-circle"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { backgroundColor: tone === "accent" ? theme.accentTint : color.surface }]}
    >
      <Icon name={icon} size={34} strokeWidth={1.7} color={tone === "accent" ? "accent" : "muted"} />
    </View>
  );
}

/** VerifyForm 보드의 개인정보 안내 (회색 판, 방패 16, 굵은 줄과 회색 줄) */
export function NoticePanel({ title, desc }: { title: string; desc: string }) {
  return (
    <View testID="verify-notice" style={styles.notice}>
      <View style={styles.noticeIcon}>
        <Icon name="shield" size={16} color="muted" />
      </View>
      <View style={styles.noticeText}>
        <Text style={styles.noticeTitle}>{title}</Text>
        <Text style={styles.noticeDesc}>{desc}</Text>
      </View>
    </View>
  );
}

/** VerifyTaken 보드의 "이미 인증한 지갑" 판 */
export function AddressPanel({ label, address }: { label: string; address: string }) {
  return (
    <View testID="verify-address" style={styles.address}>
      <Text style={styles.addressLabel}>{label}</Text>
      <Text style={styles.addressValue}>{address}</Text>
    </View>
  );
}

const semibold = "600" as const;

const styles = StyleSheet.create({
  circle: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  notice: { flexDirection: "row", gap: 10, backgroundColor: color.surface, borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: 16 },
  noticeIcon: { flexShrink: 0 },
  noticeText: { flex: 1, gap: 4 },
  noticeTitle: { fontFamily: fontFamilyFor(semibold), fontSize: fontSize.sub2, lineHeight: 19, fontWeight: semibold, color: color.ink },
  noticeDesc: { fontFamily, fontSize: fontSize.sub2, lineHeight: 19, color: color.muted },
  address: { alignSelf: "stretch", gap: 3, alignItems: "flex-start", backgroundColor: color.surface, borderRadius: radius.fieldLg, paddingVertical: 14, paddingHorizontal: 16 },
  addressLabel: { fontFamily: fontFamilyFor(semibold), fontSize: fontSize.small, fontWeight: semibold, color: color.muted },
  addressValue: { fontFamily: fontFamilyFor(semibold), fontSize: fontSize.body, fontWeight: semibold, color: color.ink, fontVariant: ["tabular-nums"] },
});
