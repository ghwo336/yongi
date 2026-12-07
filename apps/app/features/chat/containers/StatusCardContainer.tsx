import type { LiveCardView } from "@yongi/shared";
import { IconBox, KvRow, PulseDots, color, fontFamily, fontFamilyFor, fontSize, radius } from "@yongi/ui";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAnnounceWhenShown } from "../../../lib/announce";

/**
 * 꼬리표가 있는 진행 카드 (Checking, StoreConfirmed 보드, DR-43, DR-41): 흰 테두리 카드, 아이콘 상자, 이름, 부제, 오른쪽 꼬리표.
 * `checking`은 안에 점 세 개와 서버 글 한 줄뿐이고 (다른 줄을 더하지 않는다), `confirmed`는 서버가 준 줄(보증금, 취소 기한)만 그린다.
 * 모든 글(꼬리표, 한 줄, 줄)은 서버 글 그대로다. 누르면 심부름 상세. 상태를 앱이 판단하지 않는다.
 */
export function StatusCardContainer({ live }: { live: LiveCardView }) {
  const router = useRouter();
  useAnnounceWhenShown(live.state === "checking" ? live.note : undefined); // 확인하는 중이 나타나면 한 번 읽어 준다
  const lines = live.lines ?? [];
  const label = [live.title, live.sub, live.tag?.label, live.note].filter(Boolean).join(", ");
  return (
    <View testID="status-card" accessibilityRole="group" style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push({ pathname: "/errands/[id]", params: { id: live.errandId } })} style={styles.head}>
        <IconBox icon={live.icon} tone="gray" size={40} />
        <View style={styles.texts}>
          <Text style={styles.title}>{live.title}</Text>
          {live.sub !== undefined ? <Text style={styles.sub}>{live.sub}</Text> : null}
        </View>
        {live.tag !== undefined ? (
          <View testID="status-card-tag" style={[styles.tag, live.tag.tone === "good" ? styles.tagGood : styles.tagMuted]}>
            <Text style={[styles.tagText, live.tag.tone === "good" ? styles.tagTextGood : styles.tagTextMuted]}>{live.tag.label}</Text>
          </View>
        ) : null}
      </Pressable>
      {live.state === "checking" && live.note !== undefined ? (
        <View testID="status-card-note" accessible accessibilityLabel={live.note} style={styles.note}>
          <PulseDots size={6} count={3} tone="muted" />
          <Text style={styles.noteText}>{live.note}</Text>
        </View>
      ) : null}
      {live.state === "confirmed" && lines.length > 0 ? (
        <View style={styles.lines}>
          {lines.map((line, index) => (
            <KvRow key={String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

// 시안 Checking, StoreConfirmed 보드 값 그대로: 카드 모서리 20, 안쪽 16, 사이 12 (보드 폭 300, 310은 목록 최대 폭 320 안에서 맞춘다).
// 꼬리표 글 12 / 600, 안쪽 3 / 9, 모서리 11. 꼬리표 good 바탕(#E4F1EA)은 tokens에 없다: 디자인 요청 (goodTint)
const GOOD_TINT = "#E4F1EA";
const styles = StyleSheet.create({
  card: { alignSelf: "flex-start", width: "100%", maxWidth: 320, gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  texts: { flexGrow: 1, flexShrink: 1, gap: 1 },
  title: { fontFamily: fontFamilyFor("600"), fontSize: fontSize.body, color: color.ink },
  sub: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
  tag: { paddingVertical: 3, paddingHorizontal: 9, borderRadius: 11, flexShrink: 0 },
  tagMuted: { backgroundColor: color.surface },
  tagGood: { backgroundColor: GOOD_TINT },
  tagText: { fontFamily: fontFamilyFor("600"), fontSize: fontSize.small },
  tagTextMuted: { color: color.muted },
  tagTextGood: { color: color.good },
  note: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 11, paddingHorizontal: 14, borderRadius: radius.cardInner, backgroundColor: color.surface },
  noteText: { flexShrink: 1, fontFamily, fontSize: fontSize.sub, color: color.muted },
  lines: { gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.cardInner, backgroundColor: color.surface },
});
