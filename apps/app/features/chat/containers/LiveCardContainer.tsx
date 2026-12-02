import type { CardAction, LiveCardView } from "@yongi/shared";
import { CheckRow, FactNote, HandoffBar, KvRow, LiveCard, Panel, TextButton, TranscriptBubble } from "@yongi/ui";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { call } from "../../../copy/Call";
import { refundHandoff } from "../../../copy/RefundHandoff";
import { useAnnounceWhenShown } from "../../../lib/announce";
import { common } from "../../../copy/common";
import { fill } from "../../../lib/fill";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { callsServer, useCardAction } from "../hooks/use-card-action";
import { useChatState } from "../hooks/use-chat-state";
import { cardLife, emptyChatState } from "../store/chat-state";

/** 카드 안 자막은 마지막 4줄만 (calls.md, 시안 줄 수). 전체는 상세 */
const TRANSCRIPT_LINES = 4;
/** 시안 목록 간격 (카드와 그 아래 띠, 안내 줄 사이) */
const GAP = 10;

/**
 * 진행 카드 (main.md, order-live.md, order-done.md, call.md, call-done.md, refund-wait.md, refund-call.md, refund-handoff.md, handoff-done.md):
 * 같은 심부름이면 그 자리에서 바뀐다 (대화 상태가 정한다). 서버 글을 그대로 넘긴다 (`state`, `icon`, `title`, `sub`, `startedAtMs`, `doneText`).
 * 흰 판 안: 자막(마지막 4줄), 확인 줄, 끝난 통화 요약 줄, 서버가 준 버튼(`actions`: "그만 기다릴래", "통화 내용 보기").
 * 통화 카드 아래: 사용자 번호가 있어 서버가 `handoff`를 줄 때 넘기기 띠, 넘기는 중(`state: handoff`)이면 안내 한 줄.
 * 앱은 통화 상태를 판단하지 않고, 걸지도 않는다 (버튼은 서버 값, 확인 카드가 유일한 입구). 누르면 심부름 상세.
 */
export function LiveCardContainer({ live }: { live: LiveCardView }) {
  const router = useRouter();
  const me = useMe();
  const online = useOnline();
  const state = useChatState() ?? emptyChatState;
  const run = useCardAction(live.errandId);
  /** 버튼마다 따로 씀을 센다 (끊기를 눌러도 "통화 내용 보기"는 눌린다) */
  const keyOf = (button: string): string => "live:" + live.errandId + ":" + button;
  const user = me.data?.user;
  const checks = live.checks ?? [];
  const transcript = (live.transcript ?? []).slice(-TRANSCRIPT_LINES);
  const lines = live.lines ?? [];
  const actions = live.actions ?? [];
  const inside = transcript.length + checks.length + lines.length + actions.length > 0;

  const lifeOf = (button: string) => cardLife(state, keyOf(button));
  const inactive = (action: CardAction, button: string): boolean => {
    const life = lifeOf(button);
    return (!online && callsServer(action)) || life.life === "used" || life.otherBusy;
  };

  const card = (
    <LiveCard
      state={live.state}
      icon={live.icon}
      title={live.title}
      {...(live.sub !== undefined ? { sub: live.sub } : {})}
      {...(live.startedAtMs !== undefined ? { startedAtMs: live.startedAtMs } : {})}
      {...(live.doneText !== undefined ? { doneLabel: live.doneText } : {})}
      onPress={() => router.push({ pathname: "/errands/[id]", params: { id: live.errandId } })}
    >
      {inside ? (
        <Panel tone="white">
          {transcript.map((line, index) => (
            <TranscriptBubble key={"t" + String(index)} side={line.side} text={line.text} speakerLabel={line.side === "yongi" ? (user?.yongiName ?? "") : call.otherSide} />
          ))}
          {checks.map((check, index) => (
            <CheckRow key={"c" + String(index)} state={check.state} text={check.text} a11yPrefix={common.checkA11y[check.state]} />
          ))}
          {lines.map((line, index) => (
            <KvRow key={"l" + String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
          ))}
          {actions.map((button, index) => {
            const id = "a" + String(index);
            return (
              <TextButton
                key={id}
                tone="muted"
                label={button.label}
                busy={lifeOf(id).busyButton === id}
                disabled={inactive(button.action, id)}
                onPress={() => void run(button.action, { cardKey: keyOf(id), button: id, label: button.label, ...(live.callRef !== undefined ? { callRef: live.callRef } : {}) })}
              />
            );
          })}
        </Panel>
      ) : null}
    </LiveCard>
  );

  const handoff = live.handoff;
  const handoffNote = live.state === "handoff" && user?.yongiNameForms ? fill(refundHandoff.noteTemplate, { topic: user.yongiNameForms.topic }) : undefined;
  useAnnounceWhenShown(handoffNote); // 넘기는 중 안내는 나타날 때 한 번 읽어 준다 (refund-handoff.md)
  if (!handoff && handoffNote === undefined) return card;
  return (
    <View style={styles.column}>
      {card}
      {handoff ? (
        <HandoffBar
          label={handoff.label}
          button={handoff.button.label}
          busy={lifeOf("handoff").busyButton === "handoff"}
          disabled={inactive(handoff.button.action, "handoff")}
          onPress={() => void run(handoff.button.action, { cardKey: keyOf("handoff"), button: "handoff", label: handoff.button.label, ...(live.callRef !== undefined ? { callRef: live.callRef } : {}) })}
        />
      ) : null}
      {handoffNote !== undefined ? <FactNote tone="muted" size={13} text={handoffNote} /> : null}
    </View>
  );
}

// DR-34: 임시. 카드와 그 아래 띠, 안내 줄을 한 행으로 묶는 틀 (시안 목록 간격 10).
const styles = StyleSheet.create({ column: { gap: GAP } });
