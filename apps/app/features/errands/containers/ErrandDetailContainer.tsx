import { Divider, FactNote, Icon, IconBox, KvRow, PillButton, StepTimeline, TextButton, TopBar, TrainLeg, TranscriptBubble, color, fontFamily, fontFamilyFor, fontSize, radius } from "@yongi/ui";
import type { ErrandView } from "@yongi/shared";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { common } from "../../../copy/common";
import { detail as copy } from "../../../copy/Detail";
import { market } from "../../../copy/Market";
import { fill } from "../../../lib/fill";
import { useDraftStore } from "../../chat/store/draft-store";
import { DetailSkeleton } from "../../layout/ListSkeletons";
import { ReadState } from "../../layout/ReadState";
import { RatePart } from "../../chat/containers/MarketParts";
import { useMarketMine } from "../../market/hooks/use-market";
import { useMe } from "../../me/hooks/use-me";
import { useErrand } from "../hooks/use-errands";
import { GoodKvRow, ReceiptLink } from "./DetailRefundParts";

/**
 * 심부름 상세 (detail.md): 어떤 단계를 거쳤는지, 돈과 취소 조건, 영수증. 읽기만 한다 (서버 호출 없는 버튼만).
 * 단계, 줄, 조건 글은 서버가 사건을 사람 말로 바꾼 것이고 없는 줄은 그리지 않는다 (영수증 없음, 조건 없음, 통화 기록 없음).
 * 취소할 수 없으면(`cancellable` 거짓) "예약 취소"를 빼고 "말하기" 하나가 줄 너비를 다 쓴다.
 * 환불 판정 전에는 상태를 "환불됨"으로 바꾸지 않는다 (서버 글 그대로). 같은 심부름의 `errand` 사건이 오면 `useErrandSync`가 다시 읽는다.
 */
export function ErrandDetailContainer({ id }: { id: string }) {
  const router = useRouter();
  const me = useMe();
  const query = useErrand(id);
  const yongiName = me.data?.user.yongiName;
  const data = query.data;

  const talk = (): void => {
    useDraftStore.getState().setContextErrandId(id);
    router.navigate("/");
  };

  return (
    <View style={styles.screen}>
      <TopBar backLabel={copy.back} onBack={() => router.back()} />
      <ReadState query={query} hasData={data !== undefined} skeleton={<DetailSkeleton />}>
        {data ? (
          <>
            <ScrollView contentContainerStyle={styles.content}>
              <View style={styles.head}>
                <IconBox icon={data.errand.detail?.headerIcon ?? data.errand.icon} tone="gray" size={44} />
                <Text accessibilityRole="header" style={styles.title}>
                  {data.errand.title}
                </Text>
                {data.errand.detail ? <Text style={styles.subtitle}>{data.errand.detail.subtitle}</Text> : null}
                {data.errand.detail?.mockNote !== undefined ? <View style={styles.mockNote}><FactNote icon="info" tone="muted" size={12} text={data.errand.detail.mockNote} /></View> : null}
              </View>
              {data.errand.detail && data.errand.detail.steps.length > 0 ? <StepTimeline steps={data.errand.detail.steps} stateLabels={common.stepState} /> : null}
              {data.call && data.call.transcript.length > 0 ? (
                <View style={styles.transcript}>
                  {data.call.transcript.map((line, index) => (
                    <TranscriptBubble key={String(index)} side={line.side} text={line.text} speakerLabel={line.side === "yongi" ? (yongiName ?? "") : copy.otherSide} />
                  ))}
                </View>
              ) : null}
              <View style={styles.panelGroup}>
                {data.errand.detail && (data.errand.detail.train !== undefined || data.errand.detail.lines.length > 0 || data.errand.detail.condition !== undefined || data.errand.detail.refund !== undefined || data.receipt !== undefined || data.refundReceipt !== undefined) ? (
                  <View style={styles.panel}>
                    <View style={styles.panelInner}>
                      {data.errand.detail.train ? (
                        <>
                          <View style={styles.trainLeg}>
                            <TrainLeg size="lg" dep={data.errand.detail.train.dep} arr={data.errand.detail.train.arr} trainType={data.errand.detail.train.trainType} depLabel={common.trainDep} arrLabel={common.trainArr} />
                          </View>
                          <Divider />
                        </>
                      ) : null}
                      {data.errand.detail.lines.map((line, index) => (
                        <KvRow key={String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
                      ))}
                      {data.errand.detail.refund !== undefined ? <GoodKvRow label={data.errand.detail.refund.label} value={data.errand.detail.refund.value} /> : null}
                      {data.errand.detail.condition !== undefined ? <Text style={styles.condition}>{data.errand.detail.condition}</Text> : null}
                      {data.refundReceipt !== undefined ? (
                        // 환불된 심부름 (DetailRefund, DR-49): 결제 영수증 줄 다음에 환불 영수증 줄. 결제 영수증이 없으면 환불 영수증 줄만
                        <>
                          {data.receipt !== undefined ? <ReceiptLink label={copy.payReceiptLink} onPress={() => router.push({ pathname: "/errands/[id]/receipt", params: { id } })} /> : null}
                          <ReceiptLink label={copy.refundReceiptLink} onPress={() => router.push({ pathname: "/errands/[id]/receipt", params: { id, kind: "refund" } })} />
                        </>
                      ) : data.receipt !== undefined ? (
                        <TextButton icon="shield" tone="ink" topBorder label={common.receiptLink} onPress={() => router.push({ pathname: "/errands/[id]/receipt", params: { id } })} />
                      ) : null}
                    </View>
                  </View>
                ) : null}
                {data.errand.kind === "sell" || data.errand.kind === "buy" ? <DealRateRow errandId={id} /> : null}
                {data.errand.market !== undefined ? (
                  <View style={styles.withdraw}>
                    <WithdrawRow errandId={id} market={data.errand.market} />
                  </View>
                ) : null}
              </View>
            </ScrollView>
            <View style={styles.actions}>
              {data.cancellable ? (
                <View style={styles.slot}>
                  <PillButton kind="dangerSoft" size="lg" label={data.errand.kind === "train" ? copy.cancelTrain : copy.cancel} onPress={() => router.push({ pathname: "/errands/[id]/cancel", params: { id } })} />
                </View>
              ) : null}
              {yongiName ? (
                <View style={styles.slot}>
                  <PillButton kind="primary" size="lg" label={fill(copy.talkTemplate, { name: yongiName })} onPress={talk} />
                </View>
              ) : null}
            </View>
          </>
        ) : null}
      </ReadState>
    </View>
  );
}

/**
 * 내 중고 거래 상세 맨 아래 가운데 (DR-112, MarketWithdrawStates 1, 4번 타일): 열린 매물은 danger 15/600 "매물 내리기" (구하기 "구하기 그만두기"),
 * 누르면 확인 시트. 성사 제안 뒤면 그 자리에 lock 13 + 13 muted "거래가 시작돼서 내릴 수 없어요". 둘 다 아니면(내림, 끝남) 아무것도 없다.
 */
function WithdrawRow({ errandId, market }: { errandId: string; market: NonNullable<ErrandView["market"]> }) {
  const router = useRouter();
  if (market.withdrawLocked === true) {
    return (
      <View testID="withdraw-locked" style={styles.locked}>
        <Icon name="lock" size={13} color="muted" />
        <Text style={styles.lockedText}>{copy.withdrawLocked}</Text>
      </View>
    );
  }
  if (market.withdraw === undefined) return null;
  return <TextButton tone="danger" strong label={market.side === "seller" ? copy.withdrawListing : copy.withdrawWant} onPress={() => router.push({ pathname: "/errands/[id]/withdraw", params: { id: errandId } })} />;
}

/**
 * 내 중고 거래 상세의 별점 줄 (DR-103): 정산이 끝난 거래면 정산 끝 카드와 같은 별점 물음. 거기서도 매길 수 있고, 준 별점은 서버가 기억해 채워 보인다.
 * 자리와 모양은 DevAnswers1210 "거래 상세 별점" (DR-106): 정산 패널 바로 아래 따로 묶음, 매긴 뒤에는 한 줄 "내 별점".
 */
function DealRateRow({ errandId }: { errandId: string }) {
  const mine = useMarketMine();
  const deal = mine.data?.deals.find((d) => d.errandId === errandId && d.status === "released");
  if (deal?.rateFor === undefined) return null;
  return (
    <RatePart
      key={deal.id + ":" + String(deal.myRating ?? 0)}
      dealId={deal.id}
      question={deal.rateFor}
      group={{ hint: fill(market.rateHintTemplate, { name: deal.peer.yongiName }), doneLabel: market.rateDoneLabel }}
      {...(deal.myRating !== undefined ? { myRating: deal.myRating } : {})}
    />
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Detail 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingTop: 12, paddingHorizontal: 20, gap: 24, paddingBottom: 24 },
  head: { gap: 6 },
  title: { marginTop: 8, fontFamily: fontFamilyFor("700"), fontSize: fontSize.title2, lineHeight: 32, letterSpacing: -0.3, color: color.ink },
  subtitle: { fontFamily, fontSize: fontSize.body, color: color.ink },
  transcript: { gap: 6 },
  /** 시안 Detail, TrainTicket: 회색 판 모서리 20 (Panel 부품은 18이라 여기서 그린다), 안쪽 14 / 16, 사이 10 */
  panel: { backgroundColor: color.surface, borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: 16 },
  panelInner: { gap: 10 },
  /** DR-106: 정산 패널과 바로 아래 별점 묶음 사이 12 (화면 칸 사이 24 안에서 한 덩어리) */
  panelGroup: { gap: 12 },
  /** 시안 TrainTicket: 열차 줄 padding 2 0 4 */
  trainLeg: { paddingTop: 2, paddingBottom: 4 },
  /** 시안 TrainTicket: 연습 예매 글 위 4 */
  mockNote: { marginTop: 4 },
  condition: { fontFamily, fontSize: fontSize.sub2, lineHeight: 19, color: color.muted },
  actions: { flexDirection: "row", gap: 8, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 40 },
  slot: { flex: 1 },
  /** 시안 MarketWithdrawStates 1번 타일: 판과 내리기 버튼 사이 4 (묶음 사이 12 안에서) */
  withdraw: { marginTop: -8 },
  /** 시안 MarketWithdrawStates 4번 타일: 높이 44 가운데, lock 13 + 13 muted, 사이 6 */
  locked: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  lockedText: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
});
