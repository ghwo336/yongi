import { BlockButton, KvRow, Panel, TopBar, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { topUp as copy } from "../../../copy/TopUp";
import { fill } from "../../../lib/fill";
import { ReadState } from "../../layout/ReadState";
import { useOnline } from "../../net/use-online";
import { useFaucet, useWallet } from "../hooks/use-wallet";

/**
 * 테스트 돈 받기 (top-up.md): 1차(테스트넷)는 마루 faucet이 사용자 지갑으로 바로 보낸다 (서버는 돈을 거치지 않는다).
 * 금액과 "받은 뒤" 글은 서버가 준 미리 보기(`faucet`) 그대로 (앱은 계산하지 않는다). 받은 뒤에도 화면을 옮기지 않고 다시 읽은 값만 바뀐다.
 * 받기 실패는 busy만 풀고 그대로 (자동 재시도 없음), 끊김이면 비활성. 미리 보기가 없으면(테스트넷이 아님) 받기 칸을 그리지 않는다 (시안 없음).
 */
export function TopUpContainer() {
  const router = useRouter();
  const online = useOnline();
  const query = useWallet();
  const faucet = useFaucet();
  const preview = query.data?.faucet;
  const sending = useRef(false);

  return (
    <View style={styles.screen}>
      <TopBar backLabel={copy.back} onBack={() => router.back()} />
      <ReadState query={query} hasData={query.data !== undefined}>
        {preview ? (
          <>
            <View style={styles.content}>
              <Text accessibilityRole="header" style={styles.title}>
                {copy.title}
              </Text>
              <Text style={styles.desc}>{copy.desc}</Text>
              <Text style={styles.amount}>{preview.amountText}</Text>
              <Panel tone="surface">
                <View style={styles.lines}>
                  <KvRow label={copy.toLabel} value={copy.toValue} />
                  <KvRow tone="strong" label={copy.afterLabel} value={preview.afterText} />
                </View>
              </Panel>
            </View>
            <View style={styles.footer}>
              <BlockButton
                size="md"
                label={fill(copy.ctaTemplate, { amount: preview.amountText })}
                busy={faucet.isPending}
                disabled={!online}
                onPress={() => {
                  // 두 번 눌러도 한 번 (busy 표시가 그려지기 전의 누름도 막는다). 자동 재시도 없음
                  if (sending.current) return;
                  sending.current = true;
                  faucet.mutate(undefined, { onSettled: () => (sending.current = false) });
                }}
              />
            </View>
          </>
        ) : null}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 TopUp 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { flex: 1, paddingTop: 12, paddingHorizontal: 20, gap: 22 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: fontSize.title2, lineHeight: 32, color: color.ink },
  desc: { marginTop: -12, fontFamily, fontSize: fontSize.sub, lineHeight: 21, color: color.muted },
  amount: { paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: color.ink, fontFamily: fontFamilyFor("700"), fontSize: fontSize.display34, lineHeight: 44, color: color.ink },
  lines: { gap: 10 }, // 시안 TopUp: 판 안 줄 사이 10
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 40 },
});
