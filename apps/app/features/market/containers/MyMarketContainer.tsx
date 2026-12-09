import { Divider, FactNote, KvRow, MarketRow, Panel, SectionLabel, SegmentTabs, TopBar, VerifiedMark, YongiNotice, color } from "@yongi/ui";
import { formatWon } from "@yongi/shared";
import type { DealView, ListingView, WantView } from "@yongi/shared";
import { useRouter } from "expo-router";
import { Fragment, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import type { ReactNode } from "react";
import { myMarket as copy, market as marketCopy } from "../../../copy/Market";
import { fill } from "../../../lib/fill";
import { MarketListSkeleton } from "../../layout/ListSkeletons";
import { ReadState } from "../../layout/ReadState";
import { useMe } from "../../me/hooks/use-me";
import { useMarketMine, useReputation } from "../hooks/use-market";

type TabKey = (typeof copy.tabs)[number]["key"];
type Row = { key: string; errandId?: string; photo?: { url: string }; title: string; sub: string; status: { label: string; tone: "muted" | "accent" | "danger" } };

/** 서버 금액은 aokrw 10진 문자열이다: 원 글로만 바꿔 보인다 (number로 세지 않는다). 모양이 아니면 그대로. */
const won = (aokrw: string): string => {
  try {
    return formatWon(BigInt(aokrw));
  } catch {
    return aokrw;
  }
};

/** 부제는 만날 곳을 먼저: "합정역 · 180,000원" (DR-91). 곳이나 뒤 글이 비면 있는 쪽만 */
const withArea = (area: string | undefined, rest: string): string => (area && rest ? fill(copy.subTemplate, { area, rest }) : area || rest);

const listingRow = (listing: ListingView): Row => ({
  key: "l" + listing.id,
  errandId: listing.errandId,
  ...(listing.photos[0] ? { photo: { url: listing.photos[0].url } } : {}),
  title: listing.title,
  sub: withArea(listing.area, won(listing.priceShown)),
  status: { label: copy.status[listing.status], tone: listing.status === "matched" ? "accent" : "muted" },
});
const wantRow = (want: WantView): Row => ({ key: "w" + want.id, errandId: want.errandId, title: want.summary, sub: withArea(want.area, want.conditions.join(", ")), status: { label: copy.status[want.status], tone: want.status === "matched" ? "accent" : "muted" } });

/**
 * 끝난 거래 행. 어느 쪽이든 `deal.errandId`(보는 사람 자기 쪽 심부름)로 상세를 연다. `listing.errandId`는 판매자 것이다.
 * 상태 글은 매물 상태가 아니라 거래 상태를 내 쪽에서 읽는다.
 */
const dealRow = (deal: DealView): Row => ({
  key: "d" + deal.id,
  errandId: deal.errandId,
  ...(deal.listing.photos[0] ? { photo: { url: deal.listing.photos[0].url } } : {}),
  title: deal.listing.title,
  sub: withArea(deal.place ?? deal.listing.area, deal.price !== undefined ? won(deal.price) : ""),
  status: { label: deal.status === "released" || deal.status === "refunded" || deal.status === "failed" ? copy.dealStatus[deal.role][deal.status] : "", tone: "muted" },
});

/**
 * 내 중고 거래 (my-market.md): 파는 중, 구하는 중, 끝난 거래 탭과 내 평판. 행 글은 서버 글(제목, 보여 줄 가격)이고 상태 글만 copy 표.
 * 행을 누르면 그 심부름 상세. 당기면 세 목록과 평판을 다시 읽는다. 한계 가격은 어디에도 없다 (서버가 주지 않는다).
 */
export function MyMarketContainer() {
  const router = useRouter();
  const me = useMe();
  const mine = useMarketMine();
  const reputation = useReputation();
  const [tab, setTab] = useState<TabKey>("selling");
  const species = me.data?.user.species;
  const data = mine.data;
  const rep = reputation.data;
  const query = {
    isPending: mine.isPending || reputation.isPending,
    isError: mine.isError || reputation.isError,
    isFetching: mine.isFetching || reputation.isFetching,
    refetch: () => Promise.all([mine.refetch(), reputation.refetch()]),
  };

  const rows = (): Row[] => {
    if (!data) return [];
    if (tab === "selling") return data.listings.filter((l) => l.status === "listed" || l.status === "matched" || l.status === "draft").map(listingRow);
    if (tab === "wanting") return data.wants.filter((w) => w.status === "wanting" || w.status === "matched" || w.status === "draft").map(wantRow);
    // 끝난 거래는 거래 행으로 (팔림, 샀어요 매물 행은 거래와 겹치므로 내린 것만 더한다)
    return [...data.deals.filter((d) => d.status === "released" || d.status === "refunded" || d.status === "failed").map(dealRow), ...data.listings.filter((l) => l.status === "withdrawn").map(listingRow), ...data.wants.filter((w) => w.status === "withdrawn").map(wantRow)];
  };

  const list = rows();
  const body = (): ReactNode => (
    <ScrollView testID="my-market-scroll" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isFetching && !query.isPending} onRefresh={() => void query.refetch()} />}>
      {list.length === 0 && species ? (
        <View style={styles.empty}>
          <YongiNotice species={species} title={copy.empty} desc={copy.emptyHint} />
        </View>
      ) : (
        <View>
          {list.map((row) => (
          <Fragment key={row.key}>
            <MarketRow {...(row.photo ? { photo: row.photo } : {})} title={row.title} sub={row.sub} status={row.status} onPress={() => {
                if (row.errandId !== undefined) router.push({ pathname: "/errands/[id]", params: { id: row.errandId } });
              }} />
            <Divider />
          </Fragment>
          ))}
        </View>
      )}
      {rep ? (
        <Panel tone="surface">
          <View style={styles.repBody}>
            <SectionLabel tone="muted" text={copy.reputation} />
            <KvRow label={copy.deals} value={fill(copy.countTemplate, { n: String(rep.deals) })} />
            <KvRow label={copy.stars} value={rep.stars === null ? copy.noStars : String(rep.stars)} />
            <KvRow label={copy.noShows} value={fill(copy.countTemplate, { n: String(rep.noShows) })} />
            {rep.verified ? <VerifiedMark label={marketCopy.verified} /> : null}
          </View>
        </Panel>
      ) : null}
      <FactNote icon="lock" tone="muted" size={12} text={copy.note} />
    </ScrollView>
  );

  return (
    <View style={styles.screen}>
      <TopBar title={copy.title} backLabel={copy.back} onBack={() => router.back()} />
      <View style={styles.tabs}>
        <SegmentTabs items={[...copy.tabs]} active={tab} onChange={(key) => setTab(key as TabKey)} />
      </View>
      <ReadState query={query} hasData={data !== undefined && rep !== undefined} skeleton={<MarketListSkeleton />}>
        {body()}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 MyMarket 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  // 시안 MyMarket: 탭 줄 padding 8px 20px 0, 탭 아래 간격과 블록 사이 gap 18
  tabs: { paddingTop: 8, paddingHorizontal: 20 },
  // 시안 MyMarket: 평판 판 안 간격 8, 목록 행은 줄마다 아래 줄 (마지막 행도)
  repBody: { gap: 8 },
  // 시안 ErrandsTabEmpty: 빈 안내는 옆 40 (목록 자리 가운데)
  empty: { paddingHorizontal: 20, paddingVertical: 40 },
  content: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 40, gap: 18 },
});
