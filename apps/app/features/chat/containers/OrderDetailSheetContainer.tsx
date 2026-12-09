import { useQueryClient } from "@tanstack/react-query";
import { formatWon } from "@yongi/shared";
import type { OptionDetail } from "@yongi/shared";
import { BlockButton, Icon, OptionCheckRow, Sheet, color, fontFamily, fontFamilyFor, radius } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { order } from "../../../copy/Order";
import { SheetReadState } from "../../layout/SheetReadState";
import { useOnline } from "../../net/use-online";
import { orderOptionsKey, useOrderOptions } from "../../errands/hooks/use-option-detail";
import { useSetOrderOptions } from "../../errands/hooks/use-errand-actions";
import { useChatDispatch } from "../hooks/use-chat-state";

type OrderDetail = Extract<OptionDetail, { kind: "order" }>;

/**
 * 주문 옵션 시트 (OrderDetail 보드, DR-70): 확인 카드의 "옵션 바꾸기"로 열린다. 옵션을 켜고 끄면 버튼 글의 합계가 바뀐다
 * ("담기 · 10,000원": 서버가 준 메뉴 값과 옵션 값을 bigint로 더해 보이는 글일 뿐이다). "담기"는 서버가 새 견적으로 같은 카드의 값과 확인 토큰을 새로 내게 하고,
 * 응답의 카드를 대화의 같은 자리에 넣는다 (새 카드가 아니다). 시트는 결제하지 않는다: 돈은 바뀐 카드의 "다녀와"로만 나간다.
 * 실패하면 시트는 그대로 두고 글을 다시 읽는다 (매진, 이미 누름 등). 자동으로 다시 하지 않는다.
 */
export function OrderDetailSheetContainer({ errandId, cardKey }: { errandId: string; cardKey: string }) {
  void cardKey;
  const router = useRouter();
  const queryClient = useQueryClient();
  const online = useOnline();
  const dispatch = useChatDispatch();
  const detail = useOrderOptions(errandId);
  const setOptions = useSetOrderOptions();
  const [picked, setPicked] = useState<readonly string[] | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);

  const close = (): void => {
    if (!sending.current) router.back();
  };

  const submit = async (optionIds: string[]): Promise<void> => {
    if (sending.current) return;
    sending.current = true; // 두 번 눌러도 한 번 (state는 다음 그림까지 늦다)
    setBusy(true);
    setFailed(false);
    try {
      const { card } = await setOptions(errandId, optionIds);
      dispatch({ type: "cardReplace", card });
      router.back();
    } catch {
      // 시트는 그대로: 값이 바뀌었을 수 있어(매진 등) 글을 다시 읽고, 버튼 위에 실패 한 줄 (DR-101)
      setFailed(true);
      setPicked(undefined);
      void queryClient.invalidateQueries({ queryKey: orderOptionsKey(errandId) });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const data = detail.data;
  return (
    <Sheet onClose={close}>
      <SheetReadState query={detail} hasData={data?.kind === "order"}>
        {data?.kind === "order" ? <Body data={data} picked={picked} onPicked={setPicked} busy={busy} failed={failed} disabled={!online} onSubmit={(ids) => void submit(ids)} /> : null}
      </SheetReadState>
    </Sheet>
  );
}

/** 지금 켜진 옵션 id (처음은 서버가 준 체크). 매진 옵션은 켜지 않는다. */
const checkedOf = (data: OrderDetail, picked: readonly string[] | undefined): string[] => (picked ?? data.options.filter((o) => o.checked).map((o) => o.id)).filter((id) => data.options.some((o) => o.id === id && o.available));

function Body({ data, picked, onPicked, busy, failed, disabled, onSubmit }: { data: OrderDetail; picked: readonly string[] | undefined; onPicked: (ids: readonly string[]) => void; busy: boolean; failed: boolean; disabled: boolean; onSubmit: (optionIds: string[]) => void }) {
  const on = checkedOf(data, picked);
  const total = data.options.filter((o) => on.includes(o.id)).reduce((sum, o) => sum + BigInt(o.amountAokrw), BigInt(data.baseAokrw));
  const toggle = (id: string): void => onPicked(on.includes(id) ? on.filter((x) => x !== id) : [...on, id]);
  return (
    <>
      {/* 시안: 제목과 부제 사이 6 */}
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {data.title}
        </Text>
        {data.sub ? <Text style={styles.sub}>{data.sub}</Text> : null}
      </View>
      {data.options.length > 0 ? (
        <View style={styles.panel}>
          {data.options.map((option, index) => (
            <OptionCheckRow key={option.id} label={option.label} price={option.price} checked={on.includes(option.id)} {...(!option.available ? { soldOut: order.soldOut } : {})} disabled={busy} divider={index < data.options.length - 1} onPress={() => toggle(option.id)} />
          ))}
        </View>
      ) : null}
      {/* 담기 실패 (DR-101): 버튼 위 가운데 alert 14 + 13 danger, 버튼과 사이 8 (시트 간격 18에서 10을 당긴다) */}
      {failed ? (
        <View testID="order-add-failed" accessibilityRole="alert" accessible accessibilityLabel={order.addFailed} style={styles.failed}>
          <Icon name="alert" size={14} color="danger" strokeWidth={1.8} />
          <Text style={styles.failedText}>{order.addFailed}</Text>
        </View>
      ) : null}
      <BlockButton label={order.addPrefix + formatWon(total)} busy={busy} disabled={disabled} onPress={() => onSubmit(on)} />
    </>
  );
}

// DR-34: 임시 (OptionDetailSheetContainer와 같은 값). 시안 OrderDetail 보드: 제목 22/30/700, 부제 14/20 muted, 제목과 부제 사이 6
const styles = StyleSheet.create({
  head: { gap: 6 },
  /** 시안: 회색 판 모서리 18, 안쪽 위아래 4, 옆 16 (줄이 위아래 12를 가진다) */
  panel: { backgroundColor: color.surface, borderRadius: radius.panel, paddingVertical: 4, paddingHorizontal: 16 },
  failed: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginBottom: -10 },
  failedText: { fontFamily, fontSize: 13, color: color.danger },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 22, lineHeight: 30, color: color.ink },
  sub: { fontFamily, fontSize: 14, lineHeight: 20, color: color.muted },
});
