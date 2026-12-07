import { useQueryClient } from "@tanstack/react-query";
import type { CardAction, OptionDetail } from "@yongi/shared";
import { BlockButton, ChoiceRow, KvRow, Panel, Sheet, color, fontFamily, fontFamilyFor } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useOnline } from "../../net/use-online";
import { optionDetailKey, useOptionDetail } from "../../errands/hooks/use-option-detail";
import { useCardAction } from "../hooks/use-card-action";
import { chatKey } from "../hooks/use-chat-state";
import { cardLife, emptyChatState } from "../store/chat-state";
import type { ChatState } from "../store/chat-state";

/**
 * 후보 세부 시트 (ReserveDetail, TrainDetail 보드, DR-63): 후보 줄을 누르면 열리고, 서버가 쓴 글 그대로 그린다 (앱은 계산하지 않는다).
 * 시트는 결제하지 않는다: 버튼은 후보 줄과 같은 `pick`을 같은 길(`useCardAction`)로 보내고, 돈은 그 뒤 확인 카드에서만 나간다.
 * 열차는 등급을 라디오로 고르고(처음은 서버가 정한 `chosen`) 고른 등급의 버튼이 `pick.seatClass`를 싣는다.
 * 글을 받기 전과 못 받았을 때는 시안이 없어 글 없이 비어 있다 (Cancel 시트와 같다). 보내기가 실패하면 시트는 그대로 두고 busy만 푼다 (자동으로 다시 하지 않는다).
 */
export function OptionDetailSheetContainer({ errandId, optionId, cardKey, label }: { errandId: string; optionId: string; cardKey: string; label: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const online = useOnline();
  const detail = useOptionDetail(errandId, optionId);
  const run = useCardAction(errandId);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const close = (): void => {
    if (!sending.current) router.back();
  };

  const submit = async (action: CardAction): Promise<void> => {
    if (sending.current) return;
    sending.current = true; // 두 번 눌러도 한 번 (state는 다음 그림까지 늦다)
    setBusy(true);
    try {
      await run(action, { cardKey, button: "opt:" + optionId, label });
    } finally {
      sending.current = false;
      setBusy(false);
    }
    // 카드가 씀으로 바뀌었으면(보내기 성공) 닫는다. 실패나 다른 버튼 진행 중이면 그대로 두되, 값이 바뀌었을 수 있어(매진 등) 글을 다시 읽는다
    const state = queryClient.getQueryData<ChatState>(chatKey) ?? emptyChatState;
    if (cardLife(state, cardKey).life === "used") router.back();
    else {
      setPicked(undefined);
      void queryClient.invalidateQueries({ queryKey: optionDetailKey(errandId, optionId) });
    }
  };

  const data = detail.data;
  return <Sheet onClose={close}>{data ? <Body data={data} picked={picked} onPick={setPicked} busy={busy} disabled={!online} onSubmit={(action) => void submit(action)} /> : null}</Sheet>;
}

function Body({ data, picked, onPick, busy, disabled, onSubmit }: { data: OptionDetail; picked: string | undefined; onPick: (id: string) => void; busy: boolean; disabled: boolean; onSubmit: (action: CardAction) => void }) {
  const chosen = data.kind === "train" ? data.choices.find((c) => c.id === (picked ?? data.chosen)) : undefined;
  const button = data.kind === "reserve" ? data.button : chosen?.button;
  return (
    <>
      {/* 시안: 제목과 부제 사이 6 */}
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {data.title}
        </Text>
        {data.sub ? <Text style={styles.sub}>{data.sub}</Text> : null}
      </View>
      {data.rows.length > 0 ? (
        <Panel tone="surface">
          <View style={styles.rows}>
            {data.rows.map((line, index) => (
              <KvRow key={String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
            ))}
          </View>
        </Panel>
      ) : null}
      {data.kind === "train" ? (
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {data.choices.map((choice) => (
            <ChoiceRow key={choice.id} label={choice.label} price={choice.price} {...(choice.note !== undefined ? { note: choice.note } : {})} selected={choice.id === chosen?.id} disabled={!choice.available || busy} onPress={() => onPick(choice.id)} />
          ))}
        </View>
      ) : null}
      {button ? <BlockButton label={button.label} busy={busy} disabled={disabled} onPress={() => onSubmit(button.action)} /> : null}
    </>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 ReserveDetail, TrainDetail 값 그대로: 제목 22/30/700, 부제 14/20 muted, 줄 사이 10, 등급 사이 8).
const styles = StyleSheet.create({
  head: { gap: 6 },
  rows: { gap: 10 },
  choices: { gap: 8 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: 22, lineHeight: 30, color: color.ink },
  sub: { fontFamily, fontSize: 14, lineHeight: 20, color: color.muted },
});
