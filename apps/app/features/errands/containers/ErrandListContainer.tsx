import { ErrandRow, LiveCard, PulseDots, SegmentTabs, TabTitle, YongiAvatar, YongiNotice, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import type { ErrandView } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";
import { errands as copy } from "../../../copy/Errands";
import { ErrandListSkeleton } from "../../layout/ListSkeletons";
import { ReadState } from "../../layout/ReadState";
import { useTabPagerMomentum } from "../../layout/tab-pager/pager-context";
import { useTabRepress } from "../../layout/tab-press";
import { useMe } from "../../me/hooks/use-me";
import { useErrands, usePrefetchErrand } from "../hooks/use-errands";
import type { ErrandTab } from "../hooks/use-errands";

type Row = { key: string; kind: "label"; text: string; market?: boolean } | { key: string; kind: "errand"; errand: ErrandView; divider?: boolean };

/** 중고 줄 순서 (DR-110): 내 확인 필요가 맨 위, 그다음 최근 바뀐 순 */
function byMarketOrder(a: ErrandView, b: ErrandView): number {
  const need = Number(b.market?.needsYou === true) - Number(a.market?.needsYou === true);
  return need !== 0 ? need : (b.market?.changedAtMs ?? 0) - (a.market?.changedAtMs ?? 0);
}

/**
 * 묶음 제목 넣기: 하는 중(`live`가 있는 행)은 "하는 중" 아래 모으고, 나머지는 `dayLabel`이 연달아 같은 행끼리 한 묶음 (서버 순서).
 * 글은 서버 것 그대로 (`dayLabel`). "하는 중"만 시안 글이다.
 * 하는 중 탭 (DR-110, ErrandsMarket 보드): 묶음 제목 없이 짧은 심부름 진행 카드가 위, 그 아래 묶음 제목 "중고"와 중고 줄 (사이 선).
 * 그 밖의 줄(진행 카드도 중고도 아닌 것)은 그 아래 날짜 묶음으로.
 */
export function toRows(errands: ErrandView[], tab: ErrandTab = "all"): Row[] {
  const rows: Row[] = [];
  const live = errands.filter((errand) => errand.live !== undefined);
  const running = tab === "running";
  if (live.length > 0) {
    if (!running) rows.push({ key: "label:running", kind: "label", text: copy.runningLabel });
    for (const errand of live) rows.push({ key: errand.id, kind: "errand", errand });
  }
  const market = running ? errands.filter((errand) => errand.live === undefined && errand.market !== undefined).sort(byMarketOrder) : [];
  if (market.length > 0) {
    rows.push({ key: "label:market", kind: "label", text: copy.marketLabel, market: true });
    market.forEach((errand, i) => rows.push({ key: errand.id, kind: "errand", errand, divider: i < market.length - 1 }));
  }
  let last: string | undefined;
  for (const errand of errands) {
    if (errand.live !== undefined || market.includes(errand)) continue;
    if (errand.dayLabel !== last) {
      rows.push({ key: "label:" + errand.id, kind: "label", text: errand.dayLabel });
      last = errand.dayLabel;
    }
    rows.push({ key: errand.id, kind: "errand", errand });
  }
  return rows;
}

/**
 * 심부름 내역 탭 (errands.md, errands-empty.md, errands-tab-empty.md, state-loading.md, state-fail.md): 제목, 탭, 목록.
 * 읽기만 한다 (뮤테이션 없음). 탭마다 캐시, 당기면 첫 쪽 다시, 끝에 닿으면 다음 쪽 (목록 끝 가운데 점).
 * 전체 탭이 비었으면 안내와 "시키러 가기", 다른 탭이 비었으면 제목만. 처음 기다림은 300ms 넘으면 점, 실패는 "다시 시도".
 */
export function ErrandListContainer() {
  const router = useRouter();
  const me = useMe();
  const [tab, setTab] = useState<ErrandTab>("all");
  const query = useErrands(tab);
  const prefetch = usePrefetchErrand();
  const listRef = useRef<FlatList<Row>>(null);
  // 심부름 내역 탭을 다시 누르면 맨 위로 (errands.md "탭 다시 누름")
  const momentum = useTabPagerMomentum();
  useTabRepress("errands", () => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
  const species = me.data?.user.species;
  const errands = query.data?.pages.flatMap((page) => page.errands);
  const open = (errand: ErrandView): void => {
    // 흥정 중인 중고 줄은 그 용이끼리 이야기 화면 (DR-110). 그 밖은 내 심부름 상세
    if (errand.market?.threadId !== undefined) {
      router.push({ pathname: "/peer/[threadId]", params: { threadId: errand.market.threadId } });
      return;
    }
    prefetch(errand.id);
    router.push({ pathname: "/errands/[id]", params: { id: errand.id } });
  };

  const render = (row: Row): ReactNode => {
    if (row.kind === "label") return <Text accessibilityRole="header" style={styles.labelText}>{row.text}</Text>;
    const { errand } = row;
    if (errand.live !== undefined) {
      return (
        <LiveCard
          compact
          state="paying"
          icon={errand.icon}
          {...(errand.kindLabel !== undefined ? { kindTag: errand.kindLabel } : {})}
          title={errand.title}
          sub={errand.sub}
          startedAtMs={errand.live.startedAtMs}
          inlineNote={
            <>
              {species ? <YongiAvatar species={species} size={20} /> : null}
              <Text style={styles.noteText}>{errand.live.note}</Text>
            </>
          }
          onPress={() => open(errand)}
        />
      );
    }
    return (
      <ErrandRow
        icon={errand.icon}
        {...(errand.kindLabel !== undefined ? { kindLabel: errand.kindLabel } : {})}
        {...(errand.thumb !== undefined ? { thumbUrl: errand.thumb.url } : {})}
        title={errand.title}
        sub={errand.sub}
        {...(errand.amount !== undefined && !(errand.status === "cancelled" && errand.amountTag === undefined) ? { amount: errand.amount } : {})}
        status={errand.statusTag}
        struck={errand.struck}
        {...(errand.amountTag !== undefined ? { amountTag: errand.amountTag.label } : {})}
        onPress={() => open(errand)}
      />
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TabTitle title={copy.title} />
      </View>
      <SegmentTabs edge items={[...copy.tabs]} active={tab} onChange={(key) => setTab(key as ErrandTab)} />
      <View style={[styles.content, errands === undefined && query.isError && !query.isFetching ? styles.contentState : null]}>
        <ReadState query={query} hasData={errands !== undefined} skeleton={<ErrandListSkeleton />}>
          {errands !== undefined && errands.length === 0 ? (
            species ? (
              <View style={styles.empty}>
                {tab === "all" ? (
                  <YongiNotice species={species} title={copy.emptyTitle} desc={copy.emptyDesc} action={{ label: copy.emptyAction, onPress: () => router.navigate("/") }} />
                ) : (
                  <YongiNotice species={species} title={copy.tabEmpty[tab]} />
                )}
              </View>
            ) : null
          ) : (
            <FlatList<Row>
              ref={listRef}
              testID="errand-list"
              {...momentum}
              data={errands ? toRows(errands, tab) : []}
              keyExtractor={(row) => row.key}
              renderItem={({ item, index }) => (
                <View style={item.kind === "label" ? [styles.label, index > 0 ? (item.market === true ? styles.marketLabelGap : styles.labelGap) : null] : item.errand.live !== undefined ? styles.live : item.divider === true ? styles.divider : null}>{render(item)}</View>
              )}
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

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  /** 시안 Errands header: padding 62px 20px 0 */
  header: { paddingTop: 62, paddingHorizontal: 20 },
  content: { flex: 1 },
  /** 시안 StateLoading, StateFail: 내용 자리 padding 0 40px 140px (점과 실패 글은 메뉴바 위 가운데) */
  contentState: { paddingHorizontal: 40, paddingBottom: 140 },
  /** 시안 ErrandsEmpty, ErrandsTabEmpty: 남은 자리 가운데, padding 0 40px 140px */
  empty: { flex: 1, justifyContent: "center", paddingHorizontal: 40, paddingBottom: 140 },
  list: { paddingTop: 16, paddingHorizontal: 20, paddingBottom: 110 },
  label: { paddingBottom: 2 },
  /** 시안 Errands: 묶음 제목 13 / 600 회색 (SectionLabel 회색은 400이라 여기서 그린다) */
  labelText: { fontFamily: fontFamilyFor("600"), fontSize: fontSize.sub2, color: color.muted },
  labelGap: { paddingTop: 18 },
  /** 시안 ErrandsMarket: 진행 카드 아래 묶음 제목 "중고" 위 14, 중고 줄 사이 선 1 line */
  marketLabelGap: { paddingTop: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: color.line },
  live: { paddingTop: 6 },
  footer: { alignItems: "center", paddingVertical: 16 },
  noteText: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
});
