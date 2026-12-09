import { BlockButton, Icon, KvRow, Panel, TopBar, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import { StyleSheet, Text, View } from "react-native";
import { topUp as copy } from "../../../copy/TopUp";
import { topUpEmpty } from "../../../copy/TopUpEmpty";
import { announce } from "../../../lib/announce";
import { useServices } from "../../../lib/services";
import { CopyGlyph } from "../components/Glyphs";
import { fill } from "../../../lib/fill";
import { ReadState } from "../../layout/ReadState";
import { useOnline } from "../../net/use-online";
import { useFaucet, useWallet } from "../hooks/use-wallet";

/**
 * 테스트 돈 받기 (top-up.md): 1차(테스트넷)는 마루 faucet이 사용자 지갑으로 바로 보낸다 (서버는 돈을 거치지 않는다).
 * 금액과 "받은 뒤" 글은 서버가 준 미리 보기(`faucet`) 그대로 (앱은 계산하지 않는다). 받은 뒤에도 화면을 옮기지 않고 다시 읽은 값만 바뀐다.
 * 받기 실패는 busy만 풀고 그대로 (자동 재시도 없음), 끊김이면 비활성. 미리 보기가 없으면(테스트넷이 아님) 받기 칸을 그리지 않는다 (시안 없음).
 */
/** 복사했어요가 보이는 시간 (DR-69: 1.5초) */
export const TOPUP_COPIED_MS = 1500;

export function TopUpContainer() {
  const router = useRouter();
  const online = useOnline();
  const query = useWallet();
  const faucet = useFaucet();
  const preview = query.data?.faucet;
  const sending = useRef(false);
  const { clipboard, haptics } = useServices();
  // 받기 창구가 없다 (미리 보기가 없거나, 받기를 눌렀더니 서버가 SERVICE_UNAVAILABLE): TopUpEmpty (DR-58)
  const closed = preview === undefined || isUnavailable(faucet.error);
  const address = query.data?.address;
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copyAddress = (): void => {
    if (address === undefined) return;
    void clipboard.copy(address);
    haptics.selection();
    // 1.5초 동안 큰 버튼이 체크 + "복사했어요" (DR-69). 다시 누르면 1.5초를 새로 세고, 화면 읽기는 누를 때마다 한 번 알린다
    setCopied(true);
    announce(topUpEmpty.copied);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), TOPUP_COPIED_MS);
  };

  return (
    <View style={styles.screen}>
      <TopBar backLabel={copy.back} onBack={() => router.back()} />
      <ReadState query={query} hasData={query.data !== undefined}>
        {closed && address !== undefined ? (
          <>
            <View style={styles.emptyContent}>
              <View style={styles.emptyHead}>
                <Text accessibilityRole="header" style={styles.emptyTitle}>
                  {topUpEmpty.title}
                </Text>
                <Text style={styles.emptyDesc}>{topUpEmpty.desc}</Text>
              </View>
              <View style={styles.addressBox}>
                <Text style={styles.addressLabel}>{topUpEmpty.addressLabel}</Text>
                <View style={styles.addressRow}>
                  <Text selectable style={styles.address}>
                    {address}
                  </Text>
                  <Pressable testID="topup-copy-icon" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden onPress={copyAddress} style={styles.copyIcon}>
                    <CopyGlyph />
                  </Pressable>
                </View>
              </View>
            </View>
            <View style={styles.footer}>
              <BlockButton
                size="md"
                label={copied ? topUpEmpty.copied : topUpEmpty.copy}
                leading={copied ? <Icon name="check" size={16} color="bg" strokeWidth={2.2} /> : <CopyGlyph size={18} tone="bg" />}
                onPress={copyAddress}
              />
            </View>
          </>
        ) : preview ? (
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

function isUnavailable(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "SERVICE_UNAVAILABLE";
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 TopUp 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { flex: 1, paddingTop: 12, paddingHorizontal: 20, gap: 22 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: fontSize.title2, lineHeight: 32, color: color.ink },
  desc: { marginTop: -12, fontFamily, fontSize: fontSize.sub, lineHeight: 21, color: color.muted },
  amount: { paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: color.ink, fontFamily: fontFamilyFor("700"), fontSize: fontSize.display34, lineHeight: 44, color: color.ink },
  lines: { gap: 10 }, // 시안 TopUp: 판 안 줄 사이 10
  // TopUpEmpty 보드: 제목 24/32, 설명 15/23, 주소 판 18 안쪽 14 16, 복사 아이콘 버튼 40 (모서리 12, 1px 선)
  emptyContent: { flex: 1, paddingTop: 12, paddingHorizontal: 20, gap: 18 },
  emptyHead: { gap: 10 },
  emptyTitle: { fontFamily: fontFamilyFor("700"), fontSize: fontSize.title2, lineHeight: 32, color: color.ink },
  emptyDesc: { fontFamily, fontSize: fontSize.body, lineHeight: 23, color: color.muted },
  addressBox: { gap: 6, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, backgroundColor: color.surface },
  addressLabel: { fontFamily: fontFamilyFor("600"), fontSize: fontSize.small, color: color.muted },
  addressRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  address: { flexGrow: 1, flexShrink: 1, fontFamily: fontFamilyFor("600"), fontSize: fontSize.body, lineHeight: 22, color: color.ink },
  copyIcon: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: color.line, backgroundColor: color.bg, alignItems: "center", justifyContent: "center" },
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 40 },
});
