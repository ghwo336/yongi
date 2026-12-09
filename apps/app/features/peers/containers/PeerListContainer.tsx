import { PeerThreadRow, PromptChip, PulseDots, SegmentTabs, TabTitle, YongiAvatar, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { nameForms } from "@yongi/shared";
import type { PeerListTab, PeerThreadView } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { peer as copy } from "../../../copy/Peer";
import { fill } from "../../../lib/fill";
import { useDraftStore } from "../../chat/store/draft-store";
import { PeerListSkeleton } from "../../layout/ListSkeletons";
import { ReadState } from "../../layout/ReadState";
import { useTabPagerMomentum } from "../../layout/tab-pager/pager-context";
import { useTabRepress } from "../../layout/tab-press";
import { useMe } from "../../me/hooks/use-me";
import { usePeerThreads } from "../hooks/use-peers";

type Row =
  | { key: string; kind: "label"; text: string }
  | { key: string; kind: "thread"; thread: PeerThreadView; last: boolean };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 때 글: 한 시간 안은 "방금", "3분 전", 하루 안은 "2시간 전", 그 뒤는 서버가 준 날짜 글 ("12월 5일") */
export function timeLabelOf(thread: Pick<PeerThreadView, "updatedAtMs" | "dateLabel">, nowMs: number): string {
  const age = Math.max(0, nowMs - thread.updatedAtMs);
  if (age < MINUTE) return copy.time.now;
  if (age < HOUR) return fill(copy.time.minutesTemplate, { n: String(Math.floor(age / MINUTE)) });
  if (age < DAY) return fill(copy.time.hoursTemplate, { n: String(Math.floor(age / HOUR)) });
  return thread.dateLabel;
}

/** 마지막 말 줄: 이름: 글 (시스템 줄은 글만). 말이 아직 없으면 빈 글 */
export function lastLineOf(thread: PeerThreadView, yongiName: string): string {
  const last = thread.lastMessage;
  if (last === undefined) return "";
  if (last.from === "system") return last.text;
  return fill(copy.lastTemplate, { name: last.from === "mine" ? yongiName : thread.theirs.name, text: last.text });
}

/**
 * 묶음 제목 넣기 (peer-list.md, DR-97): 진행 중 탭은 세 묶음 "내 확인이 필요해요", "이야기 중", "거래 중" (거래 중과 확인 중 줄). 빈 묶음은 제목도 숨긴다. 끝남 탭은 묶음 없이 그대로.
 * 서버가 이미 순서를 정했다 (내 확인 필요 먼저, 각 최근 순). 묶음의 마지막 줄은 아래 선이 없다.
 */
export function toRows(threads: PeerThreadView[], tab: PeerListTab): Row[] {
  if (tab === "done") return threads.map((thread, index) => ({ key: thread.id, kind: "thread", thread, last: index === threads.length - 1 }));
  const rows: Row[] = [];
  const groups = [
    { label: copy.needsLabel, items: threads.filter((t) => t.status === "needs_you") },
    { label: copy.talkingLabel, items: threads.filter((t) => t.status === "talking") },
    { label: copy.tradingLabel, items: threads.filter((t) => t.status === "trading" || t.status === "checking") },
  ];
  for (const group of groups) {
    if (group.items.length === 0) continue;
    rows.push({ key: "label:" + group.label, kind: "label", text: group.label });
    group.items.forEach((thread, index) => rows.push({ key: thread.id, kind: "thread", thread, last: index === group.items.length - 1 }));
  }
  return rows;
}

/**
 * 용이끼리 탭 (peer-list.md, peer-empty.md): 제목, 탭, 목록. 읽기만 한다 (돈도 말하기도 여기서 하지 않는다).
 * 줄을 누르면 이야기 화면, 비었으면 안내와 예시 문장 (누르면 대화 탭으로 가서 입력칸에 글만 넣는다, 보내지 않는다).
 * 첫 기다림은 300ms 넘으면 줄 뼈대 (PeerListSkeleton, DR-91), 실패는 "다시 시도". 새 말과 상태는 스트림 사건이 캐시를 다시 읽게 한다.
 */
export function PeerListContainer() {
  const router = useRouter();
  const me = useMe();
  const [tab, setTab] = useState<PeerListTab>("live");
  const query = usePeerThreads(tab);
  const listRef = useRef<FlatList<Row>>(null);
  const momentum = useTabPagerMomentum();
  useTabRepress("peers", () => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
  const species = me.data?.user.species;
  const yongiName = me.data?.user.yongiName ?? "";
  const threads = query.data?.pages.flatMap((page) => page.threads);
  const empty = threads !== undefined && threads.length === 0;
  // 첫 쪽 읽기에서 한 번 정한 "지금" (줄마다 다시 세면 목록이 흔들린다)
  const nowMs = useMemo(() => Date.now(), [query.dataUpdatedAt]);

  const render = (row: Row): ReactNode => {
    if (row.kind === "label") return <Text accessibilityRole="header" style={styles.labelText}>{row.text}</Text>;
    const { thread } = row;
    return (
      <PeerThreadRow
        theirs={thread.theirs}
        mine={{ species: species ?? "flower" }}
        kindLabel={thread.kindLabel}
        title={thread.title}
        lastMessage={lastLineOf(thread, yongiName)}
        timeLabel={timeLabelOf(thread, nowMs)}
        status={thread.status}
        statusLabel={copy.statusLabels[thread.status]}
        last={row.last}
        onPress={() => router.push({ pathname: "/peer/[threadId]", params: { threadId: thread.id } })}
      />
    );
  };

  const emptyView =
    tab === "done" ? (
      <View style={styles.doneEmpty}>
        <Text style={styles.doneEmptyText}>{copy.doneEmpty}</Text>
      </View>
    ) : species ? (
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
    ) : null;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TabTitle title={copy.title} />
        {!empty && species ? <Text style={styles.sub}>{fill(copy.subTemplate, { yongiSubject: nameForms(yongiName).subject })}</Text> : null}
      </View>
      <SegmentTabs edge items={[...copy.tabs]} active={tab} onChange={(key) => setTab(key as PeerListTab)} />
      <View style={[styles.content, threads === undefined && query.isError && !query.isFetching ? styles.contentState : null]}>
        <ReadState query={query} hasData={threads !== undefined} skeleton={<PeerListSkeleton />}>
          {empty ? (
            emptyView
          ) : (
            <FlatList<Row>
              ref={listRef}
              testID="peer-list"
              {...momentum}
              data={threads ? toRows(threads, tab) : []}
              keyExtractor={(row) => row.key}
              renderItem={({ item, index }) => <View style={item.kind === "label" ? [styles.label, index > 0 ? styles.labelGap : null] : null}>{render(item)}</View>}
              contentContainerStyle={styles.list}
              refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} />}
              onEndReached={() => {
                if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
              }}
              ListFooterComponent={
                query.isFetchingNextPage ? (
                  <View style={styles.footer}>
                    <PulseDots size={8} count={3} tone="accent" />
                  </View>
                ) : undefined
              }
            />
          )}
        </ReadState>
      </View>
    </View>
  );
}

// DR-34: 임시. 화면 틀 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  /** 시안 PeerList header: padding 62px 20px 0, 설명 14/20 muted (제목 아래 4) */
  header: { paddingTop: 62, paddingHorizontal: 20 },
  sub: { marginTop: 4, fontFamily, fontSize: fontSize.sub, lineHeight: 20, color: color.muted },
  content: { flex: 1 },
  contentState: { paddingHorizontal: 40, paddingBottom: 140 },
  /** 시안 PeerList: 목록 옆 20, 묶음 제목 위 14 */
  list: { paddingHorizontal: 20, paddingBottom: 110 },
  label: { paddingBottom: 2 },
  labelGap: { paddingTop: 0 },
  labelText: { marginTop: 14, fontFamily: fontFamilyFor("600"), fontSize: fontSize.sub2, color: color.muted },
  footer: { alignItems: "center", paddingVertical: 16 },
  /** 시안 PeerEmpty: 남은 자리 가운데, padding 0 28px, 사이 14 */
  empty: { flex: 1, paddingHorizontal: 28, justifyContent: "center", alignItems: "center", gap: 14, paddingBottom: 110 },
  faces: { flexDirection: "row" },
  second: { marginLeft: -14 },
  emptyTitle: { fontFamily: fontFamilyFor("700"), fontSize: 19, marginTop: 4, color: color.ink, textAlign: "center" },
  emptyDesc: { fontFamily, fontSize: fontSize.body, lineHeight: 22, color: color.muted, textAlign: "center" },
  chips: { alignSelf: "stretch", gap: 8, marginTop: 8 },
  /** 시안 PeerStates "끝남 비었음": 가운데 회색 15 한 줄 */
  doneEmpty: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 140 },
  doneEmptyText: { fontFamily, fontSize: fontSize.body, color: color.muted },
});
