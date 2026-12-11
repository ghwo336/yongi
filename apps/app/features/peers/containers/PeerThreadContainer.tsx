import { Icon, PeerMessage, PeerSummary, PeerTalkBar, color, fontFamily, fontFamilyFor, fontSize, makeTheme, YongiAvatar } from "@yongi/ui";
import { formatKstDay, isPeerDone, kstParts, withParticle } from "@yongi/shared";
import type { PeerMessageView, PeerThreadDetail, Species } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useContext, useRef } from "react";
import type { ElementRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { peer as copy } from "../../../copy/Peer";
import { fill } from "../../../lib/fill";
import { useChatNavStore } from "../../chat/store/chat-nav-store";
import { useDraftStore } from "../../chat/store/draft-store";
import { ReadState } from "../../layout/ReadState";
import { useMe } from "../../me/hooks/use-me";
import { usePeerThread } from "../hooks/use-peers";

/** 끝난 이야기: 말하기 띠도 확인 판도 없다 (상태가 거래했어요, 이야기가 끝났어요) */
const isDone = (status: PeerThreadDetail["thread"]["status"]) => isPeerDone(status);

/** 끝난 이야기 맨 아래 줄의 날짜 (DR-97): 짧은 꼴 "12월 3일(수)", 해가 다르면 연도 포함 */
export function endedDate(updatedAtMs: number, nowMs: number = Date.now()): string {
  return formatKstDay(updatedAtMs, { withYear: kstParts(updatedAtMs).year !== kstParts(nowMs).year });
}

type Item =
  | { key: string; kind: "day"; text: string }
  | { key: string; kind: "system"; text: string; message: PeerMessageView }
  | { key: string; kind: "line"; message: PeerMessageView; name: string | undefined; past: boolean };

/**
 * 날짜 줄(날이 바뀔 때), 시스템 줄, 말 줄(보내는 쪽이 바뀔 때만 이름)로 펼친다.
 * 지난 제시 칩 (DR-109): 서버가 준 `offer.past`, 또는 같은 쪽의 새 제시가 뒤에 있으면 흐리게 (상대 쪽 칩은 그대로)
 */
export function toItems(messages: PeerMessageView[], names: { mine: string; theirs: string }): Item[] {
  const items: Item[] = [];
  const lastOfferAt = new Map<PeerMessageView["from"], number>();
  messages.forEach((m, i) => {
    if (m.offer !== undefined) lastOfferAt.set(m.from, i);
  });
  let day: string | undefined;
  let sender: PeerMessageView["from"] | undefined;
  for (const message of messages) {
    if (message.dayLabel !== day) {
      day = message.dayLabel;
      items.push({ key: "day:" + message.id, kind: "day", text: message.dayLabel });
      sender = undefined;
    }
    if (message.from === "system") {
      items.push({ key: message.id, kind: "system", text: message.text, message });
      sender = undefined;
      continue;
    }
    const past = message.offer !== undefined && (message.offer.past === true || (lastOfferAt.get(message.from) ?? -1) > messages.indexOf(message));
    items.push({ key: message.id, kind: "line", message, past, name: sender === message.from ? undefined : message.from === "mine" ? names.mine : names.theirs });
    sender = message.from;
  }
  return items;
}

/**
 * 용이끼리 이야기 화면 (peer-thread.md): 머리(뒤로, 상대 얼굴, "상대와 내 용이", 사람은 보기만 해요), 요약 칸, 말 목록, 아래 띠.
 * 읽기만 한다. 사람이 쓰는 칸은 없고 "말하기"는 대화 탭으로 가서 이 심부름을 말머리로 잡는 이동이다.
 * 내 확인이 필요하면 띠 위에 판이 뜨고 "확인하러 가기"도 대화로 간다 (돈 버튼 없음, 확인 카드는 대화에 있다).
 * 새 말은 스트림 사건이 캐시에 붙인다. 맨 아래를 보고 있을 때만 따라 내려가고, 새 말은 150ms로 나타난다 (동작 줄이기면 바로).
 */
export function PeerThreadContainer({ threadId }: { threadId: string }) {
  const router = useRouter();
  const me = useMe();
  const query = usePeerThread(threadId);
  const insets = useContext(SafeAreaInsetsContext);
  const reduced = useReducedMotion();
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const atBottom = useRef(true);
  const seen = useRef<Set<string> | null>(null);
  const user = me.data?.user;
  const detail = query.data;

  const goChat = (): void => {
    if (detail) useDraftStore.getState().setContextErrandId(detail.thread.errandId);
    router.navigate("/");
  };

  /** "꽃용이에게 말하기": 대화 탭으로 가서 입력칸에 커서와 키보드 (글은 넣지 않는다) */
  const goTalk = (): void => {
    useChatNavStore.getState().requestComposerFocus();
    goChat();
  };

  /** "확인하러 가기": 대화 탭으로 가서 그 확인 카드로 스크롤하고 테두리를 켠다 */
  const goConfirm = (): void => {
    if (detail) useChatNavStore.getState().requestConfirmJump(detail.thread.errandId);
    goChat();
  };

  const header = (
    <View style={[styles.header, { paddingTop: insets?.top ?? 0 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.back} onPress={() => router.back()} style={styles.back}>
        <Icon name="back" size={22} />
      </Pressable>
      {detail && user?.yongiName !== undefined ? (
        <>
          <View style={[styles.face, { backgroundColor: makeTheme(detail.thread.theirs.species).accentTint }]}>
            <YongiAvatar species={detail.thread.theirs.species} size={24} />
          </View>
          <View style={styles.titles}>
            <Text accessibilityRole="header" style={styles.title}>
              {withParticle(detail.thread.theirs.name, "과/와") + " " + user.yongiName}
            </Text>
            <Text style={styles.sub}>{copy.watchOnly}</Text>
          </View>
        </>
      ) : null}
    </View>
  );

  const body = (data: PeerThreadDetail, yongiName: string, species: Species) => {
    // 처음 그린 말은 그냥 있고, 그 뒤에 붙은 말만 150ms로 나타난다
    if (seen.current === null) seen.current = new Set(data.messages.map((m) => m.id));
    const known = seen.current;
    const items = toItems(data.messages, { mine: yongiName, theirs: data.thread.theirs.name });
    const done = isDone(data.thread.status);
    return (
      <>
        <View style={styles.summary}>
          <PeerSummary title={data.summary.title} tag={data.summary.tag} photoUrl={data.summary.photoUrl} lines={data.summary.lines} privateNote={data.summary.privateNote} />
        </View>
        <ScrollView
          ref={scroller}
          testID="peer-messages"
          style={styles.messages}
          contentContainerStyle={styles.messagesContent}
          scrollEventThrottle={64}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            atBottom.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 40;
          }}
          onContentSizeChange={() => {
            if (atBottom.current) scroller.current?.scrollToEnd({ animated: false });
          }}
        >
          {items.map((item) => {
            const fresh = !known.has(item.key) && item.kind === "line";
            const enter = fresh && !reduced ? FadeIn.duration(150) : undefined;
            if (item.kind === "day") return <Text key={item.key} style={styles.day}>{item.text}</Text>;
            if (item.kind === "system") {
              // 받아들임 check good, 기한 지남 clock, 그만둠과 내림은 muted 글만 (DR-109, DR-111, DR-112)
              const icon = item.message.icon;
              const good = item.message.tone === "good";
              return (
                <View key={item.key} testID="peer-system-line" style={styles.systemRow}>
                  {icon !== undefined ? <Icon name={icon} size={13} color={good ? "good" : "muted"} /> : null}
                  <Text style={[styles.system, good ? styles.systemGood : null]}>{item.text}</Text>
                </View>
              );
            }
            return (
              <Animated.View key={item.key} entering={enter} style={item.message.from === "mine" ? styles.rowMine : styles.rowTheirs}>
                <PeerMessage
                  size="full"
                  from={item.message.from === "mine" ? "mine" : "theirs"}
                  name={item.name}
                  text={item.message.text}
                  mineSpecies={species}
                  theirsSpecies={data.thread.theirs.species}
                  {...(item.message.offer !== undefined ? { offer: { price: item.message.offer.price, ...(item.past ? { past: true } : {}) } } : {})}
                />
              </Animated.View>
            );
          })}
          {/* 끝 줄이 이야기 안에 이미 있으면(기한 지남, 내림, DR-111, DR-112) 맨 아래 끝 글은 겹쳐 쓰지 않는다 */}
          {done && !data.messages.some((m) => m.ends === true) ? <Text style={styles.ended}>{fill(copy.endedTemplates[data.thread.status as keyof typeof copy.endedTemplates], { date: endedDate(data.thread.updatedAtMs) })}</Text> : null}
        </ScrollView>
        {done ? null : (
          <PeerTalkBar
            label={fill(copy.talkTemplate, { yongiName })}
            onTalk={goTalk}
            needs={data.thread.status === "needs_you" ? { title: copy.needs.title, body: copy.needs.body, action: copy.needs.action, onPress: goConfirm } : undefined}
          />
        )}
      </>
    );
  };

  return (
    <View style={styles.screen}>
      {header}
      <ReadState query={query} hasData={detail !== undefined}>
        {detail && user?.yongiName !== undefined && user.species !== undefined ? body(detail, user.yongiName, user.species) : null}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 시안 PeerThread 값 그대로 (머리 52 위, 옆 8, 얼굴 34, 요약 옆 16, 말 목록 옆 16 위아래 12 사이 8).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  header: { paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  face: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  titles: { marginLeft: 4, flexShrink: 1 },
  title: { fontFamily: fontFamilyFor("600"), fontSize: 16, color: color.ink },
  sub: { fontFamily, fontSize: 12, color: color.muted },
  summary: { marginTop: 8, marginHorizontal: 16 },
  messages: { flex: 1 },
  messagesContent: { flexGrow: 1, justifyContent: "flex-end", paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  rowMine: { alignItems: "flex-end" },
  rowTheirs: { alignItems: "flex-start" },
  day: { alignSelf: "center", fontFamily, fontSize: 12, color: color.muted, paddingVertical: 4 },
  /** 시안 PeerHaggle: 가운데 시스템 줄 12/17, 아이콘 13 + 사이 5, 위아래 4 */
  systemRow: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 4 },
  system: { flexShrink: 1, fontFamily, fontSize: 12, lineHeight: 17, color: color.muted, textAlign: "center" },
  systemGood: { color: color.good },
  ended: { alignSelf: "center", fontFamily, fontSize: fontSize.sub, color: color.muted, paddingVertical: 12 },
});
