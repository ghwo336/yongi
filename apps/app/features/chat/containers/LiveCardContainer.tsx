import { PRE_MONEY_STATUSES } from "@yongi/shared";
import type { CardAction, ErrandStatus, LiveCardView } from "@yongi/shared";
import { CheckRow, FactNote, HandoffBar, KvRow, LiveCard, Panel, PeerMessage, PillButton, TextButton, TranscriptBubble } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { call } from "../../../copy/Call";
import { offline } from "../../../copy/Offline";
import { offlinePaid } from "../../../copy/OfflinePaid";
import { market as marketCopy } from "../../../copy/Market";
import { refundHandoff } from "../../../copy/RefundHandoff";
import { useAnnounceWhenShown } from "../../../lib/announce";
import { common } from "../../../copy/common";
import { fill } from "../../../lib/fill";
import { useDeal } from "../../market/hooks/use-market";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useAnyWindowOpened, useWindowOpened } from "../../sign/sign-record";
import { callsServer, useCardAction } from "../hooks/use-card-action";
import { useChatState } from "../hooks/use-chat-state";
import { cardLife, emptyChatState, errandIdOf } from "../store/chat-state";
import type { ChatState } from "../store/chat-state";

/** 카드 안 자막은 마지막 4줄만 (calls.md, 시안 줄 수). 전체는 상세 */
const TRANSCRIPT_LINES = 4;
/** 용이끼리 이야기는 마지막 6줄만 (peer-talk.md), 위에 "앞의 말 n개"로 펼친다 */
const PEER_LINES = 6;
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
  /** 버튼의 신원: 자리 번호가 아니라 글과 동작 (카드가 바뀌어 버튼 자리가 밀려도 다른 버튼의 눌림 기록을 물려받지 않는다) */
  const idOf = (button: { label: string; action: CardAction }): string => "a:" + JSON.stringify([button.label, button.action]);
  const user = me.data?.user;
  const market = live.market;
  const [expanded, setExpanded] = useState(false);
  // 상대 용이 종은 거래에서 읽는다 (진행 카드에는 이름만 있다). 읽기 전에는 내 종으로 둔다
  const deal = useDeal(market?.dealId);
  const theirsSpecies = deal.data?.peer.species ?? user?.species;
  const checks = live.checks ?? [];
  const transcript = (live.transcript ?? []).slice(-TRANSCRIPT_LINES);
  const lines = live.lines ?? [];
  const actions = live.actions ?? [];
  const peerLines = market?.lines ?? [];
  const shownPeer = expanded ? peerLines : peerLines.slice(-PEER_LINES);
  const olderCount = peerLines.length - shownPeer.length;
  const inside = transcript.length + checks.length + lines.length + actions.length + (market?.lines !== undefined ? 1 : 0) > 0;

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
      {...(market === undefined && live.startedAtMs !== undefined ? { startedAtMs: live.startedAtMs } : {})}
      {...(market !== undefined ? { statusLabel: market.statusLabel } : {})}
      {...(live.doneText !== undefined ? { doneLabel: live.doneText } : {})}
      onPress={() => router.push({ pathname: "/errands/[id]", params: { id: live.errandId } })}
    >
      {inside ? (
        <Panel tone="white">
          {olderCount > 0 ? <TextButton tone="muted" label={fill(marketCopy.olderTemplate, { n: String(olderCount) })} onPress={() => setExpanded(true)} /> : null}
          {shownPeer.map((line, index) => {
            if (line.from === "system") return <FactNote key={"p" + String(index)} tone="muted" size={12} text={line.text} />;
            const before = shownPeer[index - 1];
            const name = before?.from === line.from ? undefined : line.from === "mine" ? user?.yongiName : market?.peerName;
            return user?.species && theirsSpecies ? <PeerMessage key={"p" + String(index)} from={line.from} text={line.text} mineSpecies={user.species} theirsSpecies={theirsSpecies} {...(name !== undefined ? { name } : {})} /> : null;
          })}
          {transcript.map((line, index) => (
            <TranscriptBubble key={"t" + String(index)} side={line.side} text={line.text} speakerLabel={line.side === "yongi" ? (user?.yongiName ?? "") : call.otherSide} />
          ))}
          {checks.map((check, index) => (
            <CheckRow key={"c" + String(index)} state={check.state} text={check.text} a11yPrefix={common.checkA11y[check.state]} />
          ))}
          {lines.map((line, index) => (
            <KvRow key={"l" + String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
          ))}
          {market?.lines !== undefined ? <FactNote icon="lock" tone="muted" size={12} text={marketCopy.priceNote} /> : null}
          {actions.map((button, index) => {
            const id = idOf(button);
            // 중고 거래 진행 카드의 버튼 줄: 첫째는 주 버튼, 둘째는 글자 버튼 (deal-handoff.md)
            if (market !== undefined && index === 0)
              return (
                <PillButton
                  key={id}
                  kind="primary"
                  size="md"
                  label={button.label}
                  busy={lifeOf(id).busyButton === id}
                  disabled={inactive(button.action, id)}
                  onPress={() => void run(button.action, { cardKey: keyOf(id), button: id, label: button.label })}
                />
              );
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
      {handoffNote !== undefined ? (
        <View style={styles.note}>
          <FactNote tone="muted" size={13} text={handoffNote} />
        </View>
      ) : null}
    </View>
  );
}

// DR-34: 임시. 카드와 그 아래 띠, 안내 줄을 한 행으로 묶는 틀 (시안 목록 간격 10). 시안 RefundHandoff: 카드 밖 안내 줄 padding 0 14px, align-self flex-start.
const styles = StyleSheet.create({ column: { gap: GAP }, note: { alignSelf: "flex-start", paddingHorizontal: 14 } });

/** 끊김 멈춤 카드가 다루는 "진행 중" 상태: 결제 전 넷과 하는 중, 바깥을 기다리는 중. 끝난 것(done, failed, cancelled)과 막힘(blocked)은 아니다 (추론: 문서가 "진행 중 심부름"만 말한다). */
const IN_PROGRESS: ReadonlySet<ErrandStatus> = new Set<ErrandStatus>([...PRE_MONEY_STATUSES, "running", "waiting_external"]);

/**
 * 끊겼을 때 멈춤 카드를 그릴 심부름: 대화에서 심부름 id를 가진 가장 마지막 사건으로 정한다. 서버가 `errand` 사건을 거의 보내지 않아서
 * 실제로 받는 카드 사건으로 읽는다 (추론, 안전한 쪽으로 틀린다):
 * - `errand`: 그 상태 (진행 중이 아니면 없음)
 * - `confirm_card`: 아직 누르지 않은 살아 있는 결제, 전화, 용이끼리, 확인 카드는 결제 전(`awaiting_confirm`). 한도, 취소 카드, 누른 카드(서명 중일 수 있다), 지난 카드는 모른다 = `running`(서명 이후 글)
 * - `live_card`: 끝(`done`)이면 없음, 그 밖은 `running`
 * - `blocked`, `result`, `rating`: 끝났거나 막혔다 = 없음
 * `say`와 내 말은 건너뛴다. 결제 전이어도 서명 창 기록이 있으면 서명 이후 글이 된다 (`PausedLiveCardContainer`).
 */
export type PausedErrand = {
  errandId: string;
  status: ErrandStatus;
  /** 다른 심부름 중 아직 안 끝난 것: 진행 카드, 진행 중 errand 사건이 있는 것 */
  otherRunning: boolean;
  /** 다른 심부름 중 아직 살아 있는 확인 카드만 있는 것 (서명 창 기록이 있으면 안 끝난 것으로 센다) */
  otherPending: string[];
};

export function pausedErrandOf(state: ChatState): PausedErrand | undefined {
  const target = targetOf(state);
  if (target === undefined) return undefined;
  const last = new Map<string, "running" | "pending" | "finished">();
  for (const item of state.items) {
    if (item.kind === "user") continue;
    const event = item.event;
    if (event.type === "errand") last.set(event.errand.id, IN_PROGRESS.has(event.errand.status) ? (PRE_MONEY_STATUSES as readonly ErrandStatus[]).includes(event.errand.status) ? "pending" : "running" : "finished");
    else if (event.type === "live_card") last.set(event.live.errandId, event.live.state === "done" ? "finished" : "running");
    else if (event.type === "confirm_card") last.set(event.card.errandId, cardLife(state, item.key).life === "live" && ["pay", "call", "peer", "none"].includes(event.card.action) ? "pending" : "running");
    else if (event.type === "blocked" || event.type === "result" || event.type === "rating") last.set(errandIdOf(event) ?? "", "finished");
  }
  const others = [...last].filter(([id]) => id !== target.errandId && id !== "");
  return { ...target, otherRunning: others.some(([, kind]) => kind === "running"), otherPending: others.filter(([, kind]) => kind === "pending").map(([id]) => id) };
}

function targetOf(state: ChatState): { errandId: string; status: ErrandStatus } | undefined {
  for (let i = state.items.length - 1; i >= 0; i -= 1) {
    const item = state.items[i];
    if (item === undefined || item.kind === "user") continue;
    const event = item.event;
    switch (event.type) {
      case "errand":
        return IN_PROGRESS.has(event.errand.status) ? { errandId: event.errand.id, status: event.errand.status } : undefined;
      case "confirm_card": {
        const { life } = cardLife(state, item.key);
        const preMoney = life === "live" && ["pay", "call", "peer", "none"].includes(event.card.action);
        return { errandId: event.card.errandId, status: preMoney ? "awaiting_confirm" : "running" };
      }
      case "live_card":
        return event.live.state === "done" ? undefined : { errandId: event.live.errandId, status: "running" };
      case "blocked":
      case "result":
      case "rating":
        return undefined;
      default:
        continue;
    }
  }
  return undefined;
}

/**
 * 끊김 멈춤 카드 (offline.md, offline-paid.md): 끊긴 동안 서버가 글을 줄 수 없어 앱이 시안 글로 그린다 (`state: paused`, 누르는 곳 없음).
 * 결제 전(`PRE_MONEY_STATUSES`)이고 그 심부름으로 서명 창을 연 적이 없을 때만 "돈은 아직 안 나갔어요" (Offline).
 * 그 밖(서명 창을 연 뒤, 결제 뒤, 기록을 못 읽음)은 "결과는 다시 연결되면 알려 드릴게요" (OfflinePaid).
 */
export function PausedLiveCardContainer({ paused }: { paused: PausedErrand }) {
  const opened = useWindowOpened(paused.errandId);
  // 다른 심부름이 안 끝났으면(하는 중, 서명 창을 연 확인 카드) 지금 돈이 나가는 중일 수 있어 "안 나갔어요"라고 말하지 않는다
  const otherOpened = useAnyWindowOpened(paused.otherPending);
  const preMoney = (PRE_MONEY_STATUSES as readonly ErrandStatus[]).includes(paused.status) && !opened && !paused.otherRunning && !otherOpened;
  const copy = preMoney ? { title: offline.pausedTitle, sub: offline.pausedSub } : { title: offlinePaid.pausedTitle, sub: offlinePaid.pausedSub };
  return <LiveCard state="paused" icon="errands" title={copy.title} sub={copy.sub} />;
}
