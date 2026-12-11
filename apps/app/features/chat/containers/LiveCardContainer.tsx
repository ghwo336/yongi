import { PRE_MONEY_STATUSES, nameForms } from "@yongi/shared";
import type { CardAction, ErrandStatus, LiveCardView } from "@yongi/shared";
import { CheckRow, FactNote, HandoffBar, KvRow, LiveCard, OfflineLine, PeerMessage, PillButton, TextButton, TranscriptBubble, color, fontFamily, fontSize, radius } from "@yongi/ui";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { call } from "../../../copy/Call";
import { offline } from "../../../copy/Offline";
import { offlinePaid } from "../../../copy/OfflinePaid";
import { market as marketCopy } from "../../../copy/Market";
import { offline as offlineCopy } from "../../../copy/Offline";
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
import { StatusCardContainer } from "./StatusCardContainer";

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
export function LiveCardContainer({ live, frozen = false }: { live: LiveCardView; /** 끊겨서 멈춘 버튼 있는 카드 (DR-50, DR-51): "멈춤" 꼬리표, 끊김 줄, 모든 버튼 비활성 */ frozen?: boolean }) {
  // 꼬리표가 있는 카드 (확인하는 중, 예약 됨): 다른 모양이라 따로 그린다 (StatusCardContainer)
  if (live.state === "checking" || live.state === "confirmed") return <StatusCardContainer live={live} />;
  return <LiveCardBody live={live} state={live.state} frozen={frozen} />;
}

function LiveCardBody({ live, state: cardState, frozen }: { live: LiveCardView; state: Exclude<LiveCardView["state"], "checking" | "confirmed">; frozen: boolean }) {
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
  // 상대 용이 종은 진행 카드에 실려 온다 (DR-88). 옛 카드에는 없어 그때만 거래에서 읽고, 그것도 없으면 내 종으로 둔다
  // 거래 날 큰 카드(`big`, DR-103)는 말 그림이 없어 거래를 읽지 않는다
  const deal = useDeal(market?.peerSpecies === undefined && market?.lines !== undefined ? market.dealId : undefined);
  const theirsSpecies = market?.peerSpecies ?? deal.data?.peer.species ?? user?.species;
  const checks = live.checks ?? [];
  const transcript = (live.transcript ?? []).slice(-TRANSCRIPT_LINES);
  const lines = live.lines ?? [];
  const actions = live.actions ?? [];
  const peerLines = market?.lines ?? [];
  // 짧은 카드 (MainPeerCard, DR-88): 마지막 말 한 줄만. 전체 이야기는 "이야기 보기"로 이야기 화면에서 본다 (앞의 말 접기와 가격 안내 줄은 없어졌다)
  const lastPeer = peerLines.filter((line) => line.from !== "system").slice(-1);
  const ended = market?.ended; // 끝난 이야기 접힌 카드 (DR-95): 점과 마지막 말을 지운다
  const shownPeer = ended !== undefined ? [] : lastPeer;
  const threadId = market?.threadId;
  // 끝난 통화 요약 (CallDone 보드): 줄만 있고 맨 아래에 글자 버튼이 붙는 판
  const summary = lines.length > 0 && checks.length === 0 && transcript.length === 0 && market === undefined;
  const inside = frozen || transcript.length + checks.length + lines.length + actions.length + (live.foot !== undefined ? 1 : 0) + (market?.lines !== undefined ? 1 : 0) > 0;

  const notHanded = market !== undefined && market.peerName !== undefined && actions.some((button) => state.cards[keyOf(idOf(button))]?.notice === "not_handed");
  const lifeOf = (button: string) => cardLife(state, keyOf(button));
  const inactive = (action: CardAction, button: string): boolean => {
    const life = lifeOf(button);
    return frozen || (!online && callsServer(action)) || life.life === "used" || life.otherBusy;
  };

  const card = (
    <LiveCard
      state={cardState}
      icon={live.icon}
      title={live.title}
      {...(live.sub !== undefined ? { sub: live.sub } : {})}
      {...(market === undefined && live.startedAtMs !== undefined && !frozen ? { startedAtMs: live.startedAtMs } : {})}
      {...(market !== undefined && !frozen ? { statusLabel: market.statusLabel } : {})}
      {...(frozen ? { tag: offlineCopy.liveTag } : {})}
      {...(live.doneText !== undefined ? { doneLabel: live.doneText } : {})}
      onPress={() => router.push({ pathname: "/errands/[id]", params: { id: live.errandId } })}
      {...(ended !== undefined ? { ended: { text: ended.text, good: ended.reason === "agreed" } } : {})}
      {...(threadId !== undefined && (market?.lines !== undefined || ended !== undefined) ? { footerAction: { label: marketCopy.openThread, onPress: () => router.push({ pathname: "/peer/[threadId]", params: { threadId } }) } } : {})}
    >
      {inside ? (
        <View style={[styles.inside, summary ? styles.insideSummary : market !== undefined ? styles.insideMarket : null]}>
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
          {lines.length > 0 ? (
            <View style={summary ? styles.summaryLines : styles.lines}>
              {lines.map((line, index) => (
                <KvRow key={"l" + String(index)} label={line.label} value={line.value} {...(line.tone !== undefined ? { tone: line.tone } : {})} />
              ))}
            </View>
          ) : null}
          {frozen ? <OfflineLine text={market !== undefined ? offlineCopy.liveMarketLine : offlineCopy.banner} /> : null}
          {market !== undefined && actions.length > 0 ? (
            // 중고 거래 진행 카드의 버튼 줄: 둘이 반씩, 사이 8. 첫째는 주 알약, 나머지는 글자 버튼 15 muted 높이 44
            // (판매자 "못 만났어", 구매자 "못 받았어": DevAnswers1209f, DevAnswers1210 보드, 2026-12-11b DECISIONS 5절 "알약 아님, 같은 자리 같은 꼴")
            <View style={styles.buttons}>
              {actions.map((button, index) => {
                const id = idOf(button);
                const busy = lifeOf(id).busyButton === id;
                const disabled = inactive(button.action, id);
                const onPress = () => void run(button.action, { cardKey: keyOf(id), button: id, label: button.label });
                return (
                  <View key={id} style={styles.slot}>
                    {index === 0 ? <PillButton kind="primary" size="md" label={button.label} busy={busy} disabled={disabled} onPress={onPress} /> : <TextButton tone="muted" label={button.label} busy={busy} disabled={disabled} onPress={onPress} />}
                  </View>
                );
              })}
            </View>
          ) : (
            actions.map((button) => {
              const id = idOf(button);
              return (
                <InsideTextButton
                  key={id}
                  label={button.label}
                  busy={lifeOf(id).busyButton === id}
                  disabled={inactive(button.action, id)}
                  onPress={() => void run(button.action, { cardKey: keyOf(id), button: id, label: button.label, ...(live.callRef !== undefined ? { callRef: live.callRef } : {}) })}
                />
              );
            })
          )}
          {notHanded ? (
            // 건네기 전에 받았어 (DR-106, DevAnswers1210): 카드는 그대로, 버튼 아래 info 한 줄 (빨강 아님)
            <View style={styles.notice}>
              <FactNote icon="info" tone="muted" size={12} wrap text={fill(marketCopy.notHandedTemplate, { subject: nameForms(market?.peerName ?? "").subject })} />
            </View>
          ) : null}
          {live.foot !== undefined ? (
            // 거래 날 큰 카드 맨 아래 방패 줄 (DevAnswers1209f 판매자 타일: 글 12 muted, 옆 4)
            <View style={styles.foot}>
              <FactNote icon="shield" tone="muted" size={12} text={live.foot} />
            </View>
          ) : null}
        </View>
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
// 안쪽 흰 판 (OrderLive, Call, RefundWait 보드: 안쪽 10, 사이 6 / DealHandoff, PeerTalk 보드: 사이 8 / CallDone 보드: 위 12, 옆 14, 아래 0, 사이 4, 줄 묶음 사이 8, 안쪽 2 / 4 / 0)
const styles = StyleSheet.create({
  buttons: { flexDirection: "row", gap: 8 },
  slot: { flex: 1 },
  insideButton: { height: 40, alignItems: "center", justifyContent: "center" },
  insideButtonText: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
  column: { gap: GAP },
  note: { alignSelf: "flex-start", paddingHorizontal: 14 },
  inside: { backgroundColor: color.bg, borderRadius: radius.cardInner, padding: 10, gap: 6 },
  insideMarket: { gap: 8 },
  foot: { paddingHorizontal: 4 },
  /** DevAnswers1210: 버튼 아래 안내, 안쪽 가로 4 */
  notice: { paddingHorizontal: 4 },
  insideSummary: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 0, gap: 4 },
  lines: { gap: 8 },
  summaryLines: { gap: 8, paddingTop: 2, paddingHorizontal: 4 },
});

/**
 * 흰 판 안 글자 버튼 ("그만 기다릴래", "통화 내용 보기"): 시안 RefundWait, CallDone 보드는 높이 40, 글 13, 가운데, muted.
 * packages/ui TextButton은 높이 44, 글 15라 이 자리에는 맞지 않는다 (ui 담당에게 안쪽 크기 prop 요청 전 임시, 터치 영역은 위아래 2씩 넓혀 44).
 */
function InsideTextButton({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy: boolean; disabled: boolean }) {
  const inactive = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      hitSlop={2}
      onPress={inactive ? undefined : onPress}
      style={styles.insideButton}
    >
      <Text style={[styles.insideButtonText, disabled && !busy ? { color: color.chevron } : null]}>{label}</Text>
    </Pressable>
  );
}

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
