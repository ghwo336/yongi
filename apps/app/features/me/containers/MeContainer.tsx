import { ListGroup, MenuRow, YongiProfile, color } from "@yongi/ui";
import { explorer } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { introVideo as introCopy } from "../../../copy/IntroVideo";
import { me as copy } from "../../../copy/Me";
import { fill } from "../../../lib/fill";
import { INTRO_VIDEO_DURATION_SEC } from "../../../lib/intro-video";
import { useServices } from "../../../lib/services";
import { ReadState } from "../../layout/ReadState";
import { useTabRepress } from "../../layout/tab-press";
import { useLogout } from "../../onboarding/hooks/use-session";
import { useMarketMine } from "../../market/hooks/use-market";
import { useWallet } from "../../wallet/hooks/use-wallet";
import { useErrandStats } from "../hooks/use-errand-stats";
import { useMe } from "../hooks/use-me";

/**
 * 나 탭 (me.md, me-new.md): 용이 프로필, 지갑, 본인 인증, 설정으로 가는 목록. 읽기는 `GET /me`, `/errands/stats`, `/wallet` 셋 (같은 캐시).
 * 다녀온 심부름이 0이면 처음 글, 인증이 안 되었으면 "아직 안 했어요"(꽃색). 글은 서버가 준 값 그대로 (이름, 잔액, 인증 방법).
 * 알림 묶음과 연결된 서비스 묶음 사이에 "용이 소개 보기" 한 줄 묶음 (MeIntroRow 보드, DR-113): 값은 영상 길이, 누르면 재생 화면.
 * 본인 인증 줄은 안 됨일 때만 쌓이는 `/verify-identity`로 간다 (me.md, 됨이면 아무 일도 하지 않는다). 로그아웃은 확인 창 없이 Start로.
 */
export function MeContainer() {
  const router = useRouter();
  const { links } = useServices();
  const me = useMe();
  const stats = useErrandStats();
  const wallet = useWallet();
  const mineMarket = useMarketMine(); // 중고 줄의 값만 (못 읽어도 나 탭은 그대로)
  const logout = useLogout();
  const [leaving, setLeaving] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // 나 탭을 다시 누르면 맨 위로 (me.md "탭 다시 누름")
  useTabRepress("me", () => scroll.current?.scrollTo({ y: 0, animated: true }));
  const user = me.data?.user;
  const query = { isPending: me.isPending || stats.isPending || wallet.isPending, isError: me.isError || stats.isError || wallet.isError, isFetching: me.isFetching || stats.isFetching || wallet.isFetching, refetch: () => Promise.all([me.refetch(), stats.refetch(), wallet.refetch()]) };
  const ready = user !== undefined && stats.data !== undefined && wallet.data !== undefined;

  const leave = async (): Promise<void> => {
    if (leaving) return;
    setLeaving(true);
    try {
      await logout.mutateAsync();
      router.replace("/start");
    } finally {
      setLeaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ReadState query={query} hasData={ready}>
        {ready && user.yongiName && user.species ? (
          <ScrollView ref={scroll} testID="me-scroll" refreshControl={<RefreshControl refreshing={query.isFetching && !query.isPending} onRefresh={() => void query.refetch()} />}>
            <View style={styles.profile}>
              <YongiProfile
                species={user.species}
                name={user.yongiName}
                line={stats.data.doneCount === 0 ? copy.lineFirst : fill(copy.lineTemplate, { name: user.displayName, count: String(stats.data.doneCount) })}
              />
            </View>
            <View style={styles.groups}>
              <ListGroup>
                <MenuRow icon="wallet" label={copy.wallet} value={wallet.data.balanceText} onPress={() => router.push("/me/wallet")} />
                {me.data?.identity.verified ? (
                  <MenuRow
                    icon="tag"
                    label={copy.market}
                    {...(mineMarket.data && mineMarket.data.listings.filter((l) => l.status === "listed" || l.status === "matched").length > 0
                      ? { value: fill(copy.sellingTemplate, { n: String(mineMarket.data.listings.filter((l) => l.status === "listed" || l.status === "matched").length) }) }
                      : {})}
                    onPress={() => router.push("/me/market")}
                  />
                ) : null}
                <MenuRow
                  icon="idCard"
                  label={copy.identity}
                  {...(me.data?.identity.verified ? (me.data.identity.methodLabel !== undefined ? { value: me.data.identity.methodLabel } : {}) : { value: copy.identityNone, valueTone: "accent" as const, onPress: () => router.push("/verify-identity") })}
                />
              </ListGroup>
              <ListGroup>
                <MenuRow icon="swap" label={copy.species} value={user.yongiName} onPress={() => router.push("/me/species")} />
                <MenuRow icon="bell" label={copy.alerts} onPress={() => router.push("/me/alerts")} />
                <MenuRow icon="link" label={copy.explorer} onPress={() => void links.openExternal(explorer.address(wallet.data.address))} />
              </ListGroup>
              <ListGroup>
                <MenuRow icon="play" label={introCopy.row} value={fill(introCopy.durationTemplate, { sec: String(INTRO_VIDEO_DURATION_SEC) })} onPress={() => router.push("/me/intro-video")} />
              </ListGroup>
              <ListGroup>
                <MenuRow icon="plug" label={copy.services} onPress={() => router.push("/me/services")} />
                <MenuRow icon="logout" label={copy.logout} disabled={leaving} onPress={() => void leave()} />
                <MenuRow icon="trash" label={copy.deleteAccount} tone="danger" chevron={false} onPress={() => router.push("/me/delete")} />
              </ListGroup>
            </View>
          </ScrollView>
        ) : null}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Me 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  profile: { paddingTop: 70, paddingHorizontal: 20 },
  groups: { paddingTop: 24, paddingHorizontal: 20, paddingBottom: 110, gap: 12 },
});
