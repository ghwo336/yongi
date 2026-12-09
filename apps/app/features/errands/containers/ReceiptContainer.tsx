import { BlockButton, Icon, KvRow, ReceiptHeader, TopBar, color, fontFamily, fontSize, radius, useYongiTheme } from "@yongi/ui";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { receipt as payCopy } from "../../../copy/Receipt";
import { refundReceipt } from "../../../copy/RefundReceipt";
import { useServices } from "../../../lib/services";
import { DetailSkeleton } from "../../layout/ListSkeletons";
import { ReadState } from "../../layout/ReadState";
import { useErrand } from "../hooks/use-errands";

/**
 * 영수증 (receipt.md, refund-receipt.md): 체인이 확인한 결제 증거. 상세와 같은 캐시를 읽는다 (보통 바로 그린다).
 * 확인 줄(`proofs`)과 보낸 지갑, 받은 곳, 시간, 기록 번호는 서버가 다 만든 글 그대로 (앱은 자르거나 잇지 않는다).
 * 탐색기는 외부 브라우저로 연다. `kind`가 refund면 환불 영수증 (상세 응답의 `refundReceipt`).
 */
export function ReceiptContainer({ id, kind = "pay" }: { id: string; kind?: "pay" | "refund" }) {
  const router = useRouter();
  const { links } = useServices();
  const query = useErrand(id);
  const theme = useYongiTheme();
  const data = query.data;
  const copy = kind === "refund" ? refundReceipt : payCopy;
  const shown = kind === "refund" ? data?.refundReceipt : data?.receipt;

  return (
    <View style={styles.screen}>
      <TopBar title={copy.title} backLabel={copy.back} onBack={() => router.back()} />
      <ReadState query={query} hasData={shown !== undefined} skeleton={<DetailSkeleton />}>
        {shown ? (
          <ScrollView contentContainerStyle={styles.content}>
            <ReceiptHeader kind={shown.kind} label={copy.headerLabel} amount={shown.amount} sub={shown.title} />
            <View style={styles.proofs}>
              {shown.proofs.map((text, index) => (
                <View key={String(index)} style={styles.proof}>
                  <View style={[styles.mark, { backgroundColor: theme.accent }]}>
                    <Icon name="check" size={13} color="bg" strokeWidth={3.3} />
                  </View>
                  <Text style={styles.proofText}>{text}</Text>
                </View>
              ))}
            </View>
            <View style={styles.rows}>
              <KvRow label={copy.from} value={shown.fromText} />
              <KvRow label={copy.to} value={shown.toText} />
              <KvRow label={copy.at} value={shown.atText} />
              <KvRow label={copy.txHash} value={shown.txHashShort} />
            </View>
          </ScrollView>
        ) : null}
      </ReadState>
      {shown ? (
        <View style={styles.footer}>
          <BlockButton kind="primary" size="md" label={copy.explorer} onPress={() => void links.openExternal(shown.explorerUrl)} />
        </View>
      ) : null}
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Receipt 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingTop: 16, paddingHorizontal: 20, gap: 16, paddingBottom: 16 },
  /** 시안 Receipt, RefundReceipt: 확인 판 모서리 20, 안쪽 14 / 16, 줄 사이 10. 줄은 꽃색 원 16 안 흰 체크, 사이 10, 글 14 */
  proofs: { gap: 10, paddingVertical: 14, paddingHorizontal: 16, borderRadius: radius.card, backgroundColor: color.surface },
  proof: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  proofText: { flexShrink: 1, fontFamily, fontSize: fontSize.sub, color: color.ink },
  rows: { gap: 10, paddingHorizontal: 4 },
  footer: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 40 },
});
