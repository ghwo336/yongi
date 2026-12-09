import { BalanceCard, FactNote, SectionLabel, TopBar, TxRow, color, fontFamily, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { common } from "../../../copy/common";
import { wallet as copy } from "../../../copy/Wallet";
import { useServices } from "../../../lib/services";
import { DetailSkeleton } from "../../layout/ListSkeletons";
import { ReadState } from "../../layout/ReadState";
import { RefreshGlyph } from "../components/Glyphs";
import { useWallet } from "../hooks/use-wallet";

/** 복사했어요 글이 보이는 시간 (WalletEmpty 보드: 2초, 다시 누르면 2초를 새로 센다) */
const COPIED_MS = 2000;

/**
 * 지갑 (wallet.md, wallet-empty.md): 내 파우치 지갑 잔액, 주소, 최근 돈 흐름. 읽기만 한다 (뮤테이션 없음).
 * 돈 글(잔액, 줄 금액, 시각)은 서버가 쓴 그대로. 주소 복사는 클립보드에 전체 주소를 넣고 알약 글이 2초 "복사했어요"로 바뀐다 (토스트 없음).
 * 줄은 누를 수 없다. 최근이 없으면 빈 글 한 줄. 당기면 다시 읽는다.
 */
export function WalletContainer() {
  const router = useRouter();
  const { clipboard, haptics } = useServices();
  const query = useWallet();
  const data = query.data;
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy_ = (address: string): void => {
    void clipboard.copy(address);
    haptics.selection();
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };

  return (
    <View style={styles.screen}>
      <TopBar
        title={copy.title}
        backLabel={copy.back}
        onBack={() => router.back()}
        right={
          <Pressable accessibilityRole="button" accessibilityLabel={copy.refresh} accessibilityState={{ busy: query.isFetching }} disabled={query.isFetching} onPress={() => void query.refetch()} style={styles.refresh}>
            <RefreshGlyph />
          </Pressable>
        }
      />
      <ReadState query={query} hasData={data !== undefined} skeleton={<DetailSkeleton />}>
        {data ? (
          <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
            <BalanceCard
              label={copy.label}
              amount={data.balanceText}
              address={data.addressShort}
              topUpLabel={copy.topUp}
              copyLabel={copy.copy}
              copiedLabel={copy.copied}
              copied={copied}
              onTopUp={() => router.push("/me/topup")}
              onCopy={() => copy_(data.address)}
            />
            <View style={styles.recent}>
              <SectionLabel tone="muted" text={copy.recent} />
              {data.recent.length === 0 ? (
                <Text style={styles.empty}>{copy.empty}</Text>
              ) : (
                data.recent.map((tx, index) => <TxRow key={String(index)} title={tx.title} at={tx.at} amount={tx.amount} direction={tx.direction} directionLabels={common.txDirection} />)
              )}
            </View>
            <FactNote icon="shield" tone="muted" size={12} text={copy.note} />
          </ScrollView>
        ) : null}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Wallet, WalletEmpty 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingTop: 8, paddingHorizontal: 20, gap: 20, paddingBottom: 40 },
  refresh: { width: 44, height: 44, marginRight: 8, alignItems: "center", justifyContent: "center" }, // 시안 Wallet: 머리 오른쪽 44 x 44, 아이콘 22
  recent: { gap: 2 }, // 시안 Wallet: 제목 아래 2
  empty: { paddingVertical: 10, fontFamily, fontSize: fontSize.sub, color: color.muted },
});
