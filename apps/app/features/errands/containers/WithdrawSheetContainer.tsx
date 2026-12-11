import { useQueryClient } from "@tanstack/react-query";
import { BlockButton, Sheet, TextButton, color, fontFamily, fontFamilyFor, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { detail as copy } from "../../../copy/Detail";
import { useServices } from "../../../lib/services";
import { useDealAction } from "../../market/hooks/use-market";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { errandKey, useErrand } from "../hooks/use-errands";

/**
 * 중고 매물 내리기 확인 시트 (DR-112, MarketWithdrawStates 2번 타일, Cancel 시트와 같은 꼴). 제목과 본문은 서버 글 (`market.withdraw`).
 * 돈이 움직이지 않는 일이라 확인 토큰이 없다: "내리기"는 사용자 세션으로 내리기 API를 부른다 (매물 관리의 내리기와 같은 길).
 * 실패하면 busy만 풀고 자동으로 다시 하지 않는다. 성공하면 상세를 다시 읽고 닫는다. 거래가 시작돼 서버가 거절하면(MARKET_LISTING_CLOSED) 상세가 잠금 줄로 바뀐다.
 */
export function WithdrawSheetContainer({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const online = useOnline();
  const query = useErrand(id);
  const action = useDealAction();
  const { haptics } = useServices();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const market = query.data?.errand.market;
  const withdraw = market?.withdraw;

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  const close = (): void => {
    if (sending.current) return;
    release();
    router.back();
  };
  closeRef.current = close;

  const submit = async (): Promise<void> => {
    if (withdraw === undefined || sending.current) return;
    sending.current = true; // 두 번 눌러도 한 번
    setBusy(true);
    haptics.impactLight();
    try {
      if (withdraw.listingId !== undefined) await action.withdrawListing(withdraw.listingId);
      else if (withdraw.wantId !== undefined) await action.withdrawWant(withdraw.wantId);
      sending.current = false;
      close();
    } catch {
      sending.current = false;
      setBusy(false);
    } finally {
      void queryClient.invalidateQueries({ queryKey: errandKey(id) });
    }
  };

  if (withdraw === undefined || market === undefined) return null;
  const seller = market.side === "seller";
  return (
    <Sheet onClose={close}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {withdraw.title}
        </Text>
        <Text style={styles.body}>{withdraw.body}</Text>
      </View>
      <View style={styles.buttons}>
        <BlockButton kind="danger" size="sheet" label={seller ? copy.withdrawConfirmListing : copy.withdrawConfirmWant} busy={busy} disabled={!online} onPress={() => void submit()} />
        <TextButton tone="muted" label={copy.withdrawCancel} disabled={busy} onPress={close} />
      </View>
    </Sheet>
  );
}

// DR-34: 임시. 시트 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 MarketWithdrawStates 2번 타일 값 그대로).
const styles = StyleSheet.create({
  /** 제목 18/700, 본문 14/21 muted, 사이 8 (보드: 칸 사이 12에 본문 위 -4) */
  head: { gap: 8 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 18, color: color.ink },
  body: { fontFamily, fontSize: fontSize.sub, lineHeight: 21, color: color.muted },
  buttons: { gap: 4 },
});
