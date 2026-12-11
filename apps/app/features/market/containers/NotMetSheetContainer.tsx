import { useQueryClient } from "@tanstack/react-query";
import { AppError, formatWon, withParticle } from "@yongi/shared";
import type { NotMetChoice } from "@yongi/shared";
import { ActionRow, BlockButton, Sheet, TextButton, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { notMet as copy } from "../../../copy/Market";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { ReadState } from "../../layout/ReadState";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { dealKey, useDeal, useDealAction } from "../hooks/use-market";

/**
 * 판매자 "못 만났어" 시트 (Y-40, DR-107). 거래 날 카드의 글자 버튼 "못 만났어"가 연다 (서버 카드의 `open` market/not-met/[id]).
 * 첫 모양: 제목 "{상대}와 못 만났나요?", 본문, ActionRow 둘 (다시 잡기 `reserve`, 거래 접기 `repeat`), 48시간 안내 (보드 DevAnswers1210, MarketWithdrawStates 6번 타일).
 * "다시 잡기"는 바로 `reschedule`을 보낸다 (돈은 에스크로에 그대로). "거래 접기"는 같은 시트 안에서 확인 모양(Cancel 시트 꼴, 7번 타일)으로 바뀌고,
 * "돌려줘"를 눌러야 `cancel`을 보낸다 (서버가 운영자 키로 cancelBySeller, 돈은 구매자에게만 간다). "안 할래요"는 시트를 닫는다.
 * 실패하면 busy만 풀고 자동으로 다시 하지 않는다 (CLAUDE.md 9). 사람이 다시 누르면 같은 멱등 키 (`useDealAction.notMet`, 네트워크 오류일 때만 키가 남는다).
 * 거래 상태가 바뀌어 서버가 MARKET_DEAL_EXPIRED로 거절하면 시트를 닫는다 (카드와 대화 줄이 지금 상태를 보인다). 판매자가 아니거나 돈 맡김(funded)이 아니면 열지 않고 닫는다.
 * 보내는 중에는 끌어 닫기, 뒤로를 막는다.
 */
export function NotMetSheetContainer({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const online = useOnline();
  const deal = useDeal(id);
  const me = useMe();
  const action = useDealAction();
  const { haptics } = useServices();
  const [step, setStep] = useState<"choose" | "fold">("choose");
  const [busy, setBusy] = useState<NotMetChoice | undefined>(undefined);
  const sending = useRef(false);

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  // 닫기는 한 번만: 누름 성공과 다시 읽은 거래(gone)가 같이 닫으려 해도 router.back()이 뒤 화면까지 닫지 않게
  const closed = useRef(false);
  const close = (): void => {
    if (sending.current || closed.current) return;
    closed.current = true;
    release();
    router.back();
  };
  closeRef.current = close;

  const data = deal.data;
  // 판매자의 돈 맡김 거래가 아니다 (그 사이 건넸거나 접혔다, 구매자가 열었다): 빈 시트를 남기지 않는다.
  // 보내는 중에 gone이 되면 close()는 건너뛰므로 busy가 풀릴 때 다시 본다 (보내기가 다른 오류로 끝나도 빈 시트가 남지 않게)
  const gone = data !== undefined && (data.role !== "seller" || data.status !== "funded");
  useEffect(() => {
    if (gone) close();
  }, [gone, busy]);
  // 캐시에 남은 거래(낡은 새 날 횟수)로는 보내지 않는다: 시트가 열린 뒤 한 번 새로 읽어야, 그리고 다시 읽는 중이 아니어야 줄과 돌려줘가 켜진다
  const fresh = deal.isFetchedAfterMount && !deal.isFetching;

  const send = async (choice: NotMetChoice): Promise<void> => {
    if (data === undefined || sending.current) return;
    sending.current = true; // 두 번 눌러도 한 번
    setBusy(choice);
    haptics.impactLight();
    try {
      // round = 보고 있던 거래의 새 날 횟수 (서버 값과 다르면 서버는 아무것도 하지 않고 지금 거래를 돌려준다)
      const round = data.rescheduleCount ?? 0;
      const view = await action.notMet(id, choice, round);
      sending.current = false;
      // 서버가 200으로 답해도 아무것도 안 바뀌었을 수 있다 (낡은 횟수라 그대로 돌려줌, 접기 결과를 아직 모름): 바뀌었을 때만 닫는다.
      // 다시 잡기: 기다림 표시(횟수 그대로)나 새 날(횟수 + 1). 거래 접기: funded가 아니게 됨. 아니면 거래를 다시 읽고 시트를 그대로 둔다
      const changed = choice === "cancel" ? view.status !== "funded" : view.status === "funded" && ((view.rescheduleCount ?? 0) === round || (view.rescheduleCount ?? 0) === round + 1);
      if (changed) close();
      else {
        setBusy(undefined);
        void queryClient.invalidateQueries({ queryKey: dealKey(id) });
      }
    } catch (error) {
      sending.current = false;
      setBusy(undefined);
      void queryClient.invalidateQueries({ queryKey: dealKey(id) });
      if (error instanceof AppError && error.code === "MARKET_DEAL_EXPIRED") close(); // 이미 못 만났어를 받을 수 없는 거래: 시트를 닫는다
    }
  };

  const mine = me.data?.user.yongiName;
  const price = data?.price;
  const ready = data !== undefined && !gone && mine !== undefined && price !== undefined;
  const peer = data?.peer.yongiName ?? "";
  const amount = price !== undefined ? formatWon(BigInt(price)) : "";
  const values = { peer, peerWith: withParticle(peer, "과/와"), mineSubject: withParticle(mine ?? "", "이/가"), amountTopic: withParticle(amount, "은/는"), amountObject: withParticle(amount, "을/를") };
  const inactive = busy !== undefined || !online || !fresh;

  return (
    <Sheet onClose={close}>
      <ReadState query={deal} hasData={ready}>
        {step === "choose" ? (
          <>
            <View style={styles.chooseHead}>
              <Text accessibilityRole="header" style={styles.title}>
                {fill(copy.titleTemplate, values)}
              </Text>
              <Text style={styles.chooseBody}>{fill(copy.bodyTemplate, values)}</Text>
            </View>
            <View style={styles.rows}>
              <ActionRow icon="reserve" title={copy.rescheduleTitle} sub={fill(copy.rescheduleSubTemplate, values)} disabled={inactive} onPress={() => void send("reschedule")} />
              <ActionRow icon="repeat" title={copy.foldTitle} sub={fill(copy.foldSubTemplate, values)} disabled={inactive} onPress={() => setStep("fold")} />
            </View>
            <Text style={styles.note}>{copy.windowNote}</Text>
          </>
        ) : (
          <>
            <View style={styles.head}>
              <Text accessibilityRole="header" style={styles.title}>
                {fill(copy.foldConfirmTitleTemplate, values)}
              </Text>
              <Text style={styles.body}>{copy.foldConfirmBody}</Text>
            </View>
            <View style={styles.buttons}>
              <BlockButton kind="danger" size="sheet" label={copy.foldConfirm} busy={busy === "cancel"} disabled={!online || !fresh} onPress={() => void send("cancel")} />
              <TextButton tone="muted" label={copy.foldCancel} disabled={busy !== undefined} onPress={close} />
            </View>
          </>
        )}
      </ReadState>
    </Sheet>
  );
}

// DR-34: 임시. 시트 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다.
// 고르는 모양은 DevAnswers1210 "판매자 못 만났어" 값 (제목 18/700, 본문 13 muted 위 -6, 줄 사이 12, 안내 12 muted), 확인 모양은 MarketWithdrawStates 7번 타일 (WithdrawSheetContainer와 같은 꼴)
const styles = StyleSheet.create({
  /** 제목 18/700, 본문 13 muted, 사이 6 (보드: 칸 사이 12에 본문 위 -6) */
  chooseHead: { gap: 6 },
  chooseBody: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
  rows: { gap: 12 },
  note: { fontFamily, fontSize: fontSize.small, color: color.muted },
  /** 제목 18/700, 본문 14/21 muted, 사이 8 (보드: 칸 사이 12에 본문 위 -4) */
  head: { gap: 8 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 18, color: color.ink },
  body: { fontFamily, fontSize: fontSize.sub, lineHeight: 21, color: color.muted },
  buttons: { gap: 4 },
});
