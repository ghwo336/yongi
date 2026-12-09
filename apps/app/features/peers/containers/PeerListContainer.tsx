import { PromptChip, SegmentTabs, TabTitle, YongiAvatar, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { nameForms } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { peer as copy } from "../../../copy/Peer";
import { fill } from "../../../lib/fill";
import { useDraftStore } from "../../chat/store/draft-store";
import { useMe } from "../../me/hooks/use-me";

/**
 * 용이끼리 탭 (peer-list.md, peer-empty.md). 지금은 비었을 때(PeerEmpty)만 그린다. 목록은 계약이 생긴 뒤 이어서.
 * 예시 문장을 누르면 대화 탭으로 가서 그 글을 입력칸에 넣는다 (보내지 않는다).
 */
export function PeerListContainer() {
  const router = useRouter();
  const me = useMe();
  const [tab, setTab] = useState<string>("live");
  const species = me.data?.user.species;
  const yongiName = me.data?.user.yongiName ?? "";
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TabTitle title={copy.title} />
      </View>
      <SegmentTabs edge items={[...copy.tabs]} active={tab} onChange={setTab} />
      {species ? (
        <View style={styles.empty}>
          <View style={styles.faces}>
            <YongiAvatar species={species} size={64} backdrop="ring" />
            <View style={styles.second}>
              <YongiAvatar species="star" size={64} backdrop="tint" />
            </View>
          </View>
          <Text accessibilityRole="header" style={styles.emptyTitle}>{copy.emptyTitle}</Text>
          <Text style={styles.emptyDesc}>{fill(copy.emptyDescTemplate, { yongiName, yongiSubject: nameForms(yongiName).subject })}</Text>
          <View style={styles.chips}>
            {copy.prompts.map((prompt) => (
              <PromptChip
                key={prompt.text}
                icon={prompt.icon}
                text={prompt.text}
                onPress={() => {
                  useDraftStore.getState().setDraft(prompt.text);
                  router.navigate("/");
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

// DR-34: 임시. 화면 틀 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  /** 시안 PeerEmpty header: padding 62px 20px 0 */
  header: { paddingTop: 62, paddingHorizontal: 20 },
  /** 시안 PeerEmpty: 남은 자리 가운데, padding 0 28px, 사이 14 */
  empty: { flex: 1, paddingHorizontal: 28, justifyContent: "center", alignItems: "center", gap: 14, paddingBottom: 110 },
  faces: { flexDirection: "row" },
  second: { marginLeft: -14 },
  emptyTitle: { fontFamily: fontFamilyFor("700"), fontSize: 19, marginTop: 4, color: color.ink, textAlign: "center" },
  emptyDesc: { fontFamily, fontSize: fontSize.body, lineHeight: 22, color: color.muted, textAlign: "center" },
  chips: { alignSelf: "stretch", gap: 8, marginTop: 8 },
});
