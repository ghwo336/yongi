// design: PhotoSent.dc.html 2026-12-08c
// design: PhotoAsk.dc.html 2026-12-08c
// design: PhotoInjection.dc.html 2026-12-08c
// design: ChatWaitStart.dc.html 2026-12-09
// design: ChatWaitActivity.dc.html 2026-12-09
// design: ChatWaitSlow.dc.html 2026-12-09
// design: ChatStreaming.dc.html 2026-12-09
// design: ChatStopped.dc.html 2026-12-09
// design: ChatSendFailed.dc.html 2026-12-09
// design: DevAnswers1209.dc.html 2026-12-09c
// design: ChatWaitStart.dc.html 2026-12-09c
// design: ChatMarketFold.dc.html 2026-12-09e
// design: ChatMarketFoldStates.dc.html 2026-12-09e
// design: AskSellerQuote.dc.html 2026-12-09f
// design: DevAnswers1209f.dc.html 2026-12-09f
import { API_ROUTES, CHAT_TEXT_MAX_CHARS, PEER_QUESTION_TEXT_MAX_CHARS } from "@yongi/shared";
import { Bubble, CardFlash, FLASH_MS, MessageList, PhotoBubble, PromptChip, PulseDots, SectionLabel, SendNote, WorkLine } from "@yongi/ui";
import { useRouter } from "expo-router";
import type { StoredChatEvent } from "@yongi/shared";
import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { chatWait } from "../../../copy/Chat";
import { peerQuote } from "../../../copy/PeerQuote";
import { photos as photosCopy } from "../../../copy/Photos";
import type { FlatList } from "react-native";
import { callInterject } from "../../../copy/CallInterject";
import { home } from "../../../copy/Home";
import { fill } from "../../../lib/fill";
import { useKeyboardOpen } from "../../../lib/keyboard";
import { useServices } from "../../../lib/services";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useTabPagerMomentum } from "../../layout/tab-pager/pager-context";
import { useTabRepress } from "../../layout/tab-press";
import { DOCK_HEIGHT, LIST_PART_BOTTOM_PAD, OPEN_LIST_GAP } from "../keyboard-layout";
import { useChatDispatch, useChatItems, useLoadOlderChat } from "../hooks/use-chat-state";
import { useSendMessage } from "../hooks/use-send-message";
import { useWorkLine } from "../hooks/use-work-line";
import type { WorkLineView } from "../hooks/use-work-line";
import type { ChatItem, ChatState } from "../store/chat-state";
import { useChatNavStore } from "../store/chat-nav-store";
import { restoreOf } from "../store/fix-restore";
import { usePhotoTrayStore } from "../store/photo-tray-store";
import { useDraftStore } from "../store/draft-store";
import { answeredQuestionIds, cardLife, closedQuestionIds, errandIdOf, isCardEvent } from "../store/chat-state";
import { useScrollStore } from "../store/scroll-store";
import { planMarketFolds } from "../store/market-fold";
import type { FoldDecision } from "../store/market-fold";
import { AskCardContainer } from "./AskCardContainer";
import { ConnectCardContainer } from "./ConnectCardContainer";
import { ReplyBubble } from "./ReplyBubble";
import { ConsentCardContainer } from "./ConsentCardContainer";
import { SuggestionCardContainer } from "./SuggestionCardContainer";
import { InfoCardContainer } from "./InfoCardContainer";
import type { PausedErrand } from "./LiveCardContainer";
import { LiveCardContainer, PausedLiveCardContainer, pausedErrandOf } from "./LiveCardContainer";
import { MarketFoldContainer, MarketFoldRow } from "./MarketFoldContainer";
import { PeerQuoteContainer } from "./PeerQuoteContainer";
import { RatingContainer, ResultBubbleContainer } from "./ResultBubbleContainer";
import { WriteCardContainer } from "./WriteCardContainer";

/** `message`: 같은 말의 사진과 글은 사이를 4로 좁힌다 (PhotoSent, 다른 항목은 16) */
type Row = { key: string; node: ReactNode; message?: string };

/**
 * 대화 목록 (home.md). 기록과 스트림을 합친 항목을 아래가 가장 새로 그린다. 항목이 비었으면 인사와 예시 세 줄 (Home 보드).
 * 내 말풍선, 용이 말(say), 오는 중인 용이 말, 카드(확인, 막힘, 진행, 다녀옴, 평가)를 시안 순서대로 그린다. 카드마다 컨테이너 하나
 * (ConsentCardContainer, InfoCardContainer, LiveCardContainer, ResultBubbleContainer). 먼저 제안, 통화, 중고 카드는 그 단계에서 더한다.
 * 기록을 불러오는 중, 불러오기 실패는 해당 보드(StateLoading, StateFail)가 이 단계에 없어 아무것도 그리지 않는다.
 */
export function ChatThreadContainer() {
  const me = useMe();
  const chat = useChatItems();
  const send = useSendMessage();
  const online = useOnline();
  const older = useLoadOlderChat();
  const listRef = useRef<FlatList<Row>>(null);
  // 관성 스크롤 중에는 탭 밀기가 시작되지 않는다 (DR-87)
  const momentum = useTabPagerMomentum();
  // 대화 탭을 다시 누르면 맨 아래(마지막 메시지)로 (navigation.md "탭 다시 누름", 뒤집힌 목록이라 offset 0)
  useTabRepress("chat", () => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
  const keyboardOpen = useKeyboardOpen();
  const setAtBottom = useScrollStore((store) => store.setAtBottom);
  const reveal = useFreshSayKey(chat.state);
  const folds = useMarketFolds(chat.state);
  const user = me.data?.user;
  const state = chat.state;
  const workLine = useWorkLine(state?.reply, (state?.draft ?? "") !== "");
  const dispatch = useChatDispatch();
  const setDraft = useDraftStore((store) => store.setDraft);
  const rowsRef = useRef<Row[]>([]);
  const retries = useRef(0); // scrollToIndexFailed 다시 가기 횟수 (한 번 이동마다 0에서)
  const reducedMotion = useReducedMotion();
  const { flashKey } = useConfirmJump(state, listRef, rowsRef, retries);
  if (!user?.yongiName || !state) return null;

  const yongiName = user.yongiName;
  const rows = isEmpty(state)
    ? emptyRows(fill(home.greetingTemplate, { name: user.displayName }), yongiName, (text) => void send(text))
    : threadRows(state, yongiName, online ? undefined : pausedErrandOf(state), reveal, folds, {
        waitingLabel: fill(chatWait.waitingLabelTemplate, { subject: user.yongiNameForms?.subject ?? yongiName }),
        workLine,
        onRetry: (clientMessageId) => void send.resend(clientMessageId),
        retryDisabled: !online,
        // 고쳐 쓰기 (DR-94): 그 글을 입력칸에 되돌리고 내 말풍선을 지운다 (보낸 적 없는 말이라 서버에는 아무것도 없다).
        // 입력칸에 쓰던 글이나 미리 보기 사진이 있으면 덮어쓰지 않는다: 그대로 두고 이 말풍선과 "고쳐 쓰기"도 남겨 둔다 (글이 사라지지 않는다). 입력칸에 초점만 준다
        onFix: (item) => {
          const restore = restoreOf(item, { draft: useDraftStore.getState().draft, trayCount: usePhotoTrayStore.getState().items.length }, Date.now());
          if (restore === null) {
            useChatNavStore.getState().requestComposerFocus();
            return;
          }
          setDraft(restore.text);
          // 상대 물음에 하던 답이면 띠도 되살린다 (고친 글이 보통 말로 가지 않게)
          if (item.replyTo !== undefined) {
            const questionId = item.replyTo;
            const quote = state.items.find((it) => it.kind !== "user" && it.event.type === "peer_question" && it.event.questionId === questionId);
            if (quote !== undefined && quote.kind !== "user" && quote.event.type === "peer_question") useDraftStore.getState().setReplyTo({ questionId, peerName: quote.event.peerName });
          }
          if (restore.tray.length > 0) usePhotoTrayStore.getState().restore(restore.tray);
          if (item.clientMessageId !== undefined) dispatch({ type: "userRemoved", clientMessageId: item.clientMessageId });
        },
        flashKey,
      });
  rowsRef.current = rows;

  // 키보드가 열리면 목록은 입력창 줄 위에서 끝나고 마지막 말풍선이 8 위에 앉는다 (ChatKeyboard 보드).
  // 부품의 아래 빈 자리 170을 넘치는 만큼 목록 칸을 아래로 늘리고 가려서 지운다. 같은 나무라 목록이 다시 만들어지지 않는다.
  return (
    <View testID={keyboardOpen ? "thread-clip-open" : "thread-clip"} style={keyboardOpen ? styles.openClip : styles.closedClip}>
    <View style={keyboardOpen ? styles.openList : styles.closedList}>
    <MessageList
      items={rows}
      keyOf={(row) => row.key}
      renderItem={(row) => row.node}
      sameMessage={(a, b) => a.message !== undefined && a.message === b.message}
      listRef={listRef}
      onEndReached={older.loadOlder}
      onScrollToIndexFailed={(info) => {
        // 아직 그리지 않은 카드 자리: 평균 길이로 가까이 간 뒤 다시 간다 (몇 번까지만, 움직임 줄이기면 애니메이션 없이)
        listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
        if (retries.current >= SCROLL_RETRY_MAX) return;
        retries.current += 1;
        setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: !reducedMotion }), 100);
      }}
      onAtBottomChange={setAtBottom}
      {...momentum}
      footer={
        older.loading ? (
          <View style={styles.olderFooter}>
            <PulseDots size={8} count={3} tone="accent" />
          </View>
        ) : undefined
      }
    />
    </View>
    </View>
  );
}

// 옛 기록을 가져오는 동안 목록 위 끝 가운데 점 (conversation.md, StateLoading 보드 "목록 다음 쪽": 심부름 목록 끝 점과 같은 값)
const styles = StyleSheet.create({
  closedClip: { flex: 1 },
  closedList: { flex: 1 },
  openClip: { flex: 1, marginBottom: DOCK_HEIGHT, overflow: "hidden" },
  openList: { position: "absolute", top: 0, left: 0, right: 0, bottom: -(LIST_PART_BOTTOM_PAD - OPEN_LIST_GAP) },
  olderFooter: { alignItems: "center", paddingVertical: 16 },
  // Home 보드: 안내 글은 위 10, 옆 4 띄운다 (margin: 10px 4px 0, 줄 사이 10은 목록이 둔다)
  promptsLabel: { marginTop: 10, marginHorizontal: 4 },
});

function isEmpty(state: ChatState): boolean {
  return state.items.length === 0 && state.draft === "" && state.reply === undefined;
}

/** 답 쓰는 중 표시에 필요한 것 (DR-90): 기다림 말풍선 읽기 글, 하는 일 한 줄, 다시 보내기 */
type ReplyView = { waitingLabel: string; workLine: WorkLineView | undefined; onRetry: (clientMessageId: string) => void; retryDisabled: boolean; onFix: (item: MyItem) => void; /** 확인하러 가기로 온 카드의 key (꽃색 테두리가 켜진 동안만) */ flashKey: string | undefined };

/** 시안 순서 위에서 아래: 인사, 안내 글, 예시 셋. MessageList는 아래가 첫째라 거꾸로 만든다. */
function emptyRows(greeting: string, yongiName: string, onPrompt: (text: string) => void): Row[] {
  const rows: Row[] = [
    { key: "greeting", node: <Bubble from="yongi" text={greeting} speakerLabel={yongiName} /> },
    { key: "prompts-label", node: <View style={styles.promptsLabel}><SectionLabel tone="muted" text={home.promptsLabel} /></View> },
    ...home.prompts.map((prompt) => ({ key: "prompt:" + prompt.text, node: <PromptChip icon={prompt.icon} text={prompt.text} onPress={() => onPrompt(prompt.text)} /> })),
  ];
  return rows.reverse();
}

/**
 * `paused`가 있으면(끊김, 진행 중 심부름) 그 심부름의 진행 카드 자리를 멈춤 카드로 바꾸고(버튼이 있는 진행 카드는 그대로), 진행 카드가 없으면 맨 아래에 붙인다
 * (같은 심부름은 그 자리에서 바뀐다, offline.md 보드). 다시 이어지면 서버가 준 카드로 돌아간다.
 */
function threadRows(state: ChatState, yongiName: string, paused: PausedErrand | undefined, revealKey: string | undefined, folds: MarketFolds, view: ReplyView): Row[] {
  const rows: Row[] = [];
  let pausedPlaced = false;
  const answeredQuestions = answeredQuestionIds(state);
  const closedQuestions = closedQuestionIds(state);
  for (const [index, item] of state.items.entries()) {
    // 중고 카드 접기 (DR-98): 물건마다 마지막 사건 하나만 그린다. 옛 사건은 빠지고, 지금 눌러야 할 카드만 크게, 나머지는 한 줄
    const decision = item.kind === "user" ? undefined : folds.plan.get(index);
    if (decision?.mode === "hide") continue;
    if (decision?.mode === "fold") {
      if (paused?.errandId === decision.line.errandId) pausedPlaced = true; // 접힌 줄이 이 심부름의 자리다 (끊김 카드를 따로 붙이지 않는다)
      // 줄의 행 key는 크게 있던 카드의 key와 다르다: 카드가 시간이 지나 같은 자리에서 줄이 돼도 카드 행이 빠지며 늘 같은 접힘 움직임이 난다 (DR-103)
      rows.push({ key: item.key + ":fold", node: <MarketFoldRow big={false}><MarketFoldContainer line={decision.line} announce={folds.fresh.has(item.key)} /></MarketFoldRow> });
      continue;
    }
    if (item.kind === "user") {
      // 사진은 글 위 말풍선, 글은 그 아래 (사진만 보냈으면 글 말풍선은 없다)
      if (item.photos !== undefined) rows.push({ key: item.key, message: item.key, node: <MyPhotosContainer item={item} /> });
      if (item.photos === undefined || item.text !== "") rows.push({ key: item.photos === undefined ? item.key : item.key + ":text", message: item.key, node: <MyBubble text={item.text} {...(item.interjected === true ? { footnote: fill(callInterject.interjectedTemplate, { name: yongiName }) } : {})} /> });
      // 내 말풍선 아래 줄 (DR-90): 멈췄어요, 답을 받지 못했어요 · 다시 보내기. 목록 간격 16에서 -10은 부품이 가진다 (같은 말로 묶지 않는다)
      if (item.note === "stopped") rows.push({ key: "note:" + item.key, node: <SendNote kind="stopped" label={chatWait.stoppedLabel} /> });
      // 상대 물음에 한 답이 닫힌 물음이라 전해지지 못했다 (DR-102): 같은 말을 다시 보내도 같아서 다시 보내기 없이 한 줄
      if (item.note === "closed") rows.push({ key: "note:" + item.key, node: <SendNote kind="stopped" label={peerQuote.closedLabel} /> });
      if (item.note === "fix") {
        // 같은 거절 (DR-94): 이유 + 고쳐 쓰기. 이유 코드를 모르면 이 줄은 오지 않는다 (보통 실패, 다시 보내기)
        const template = fixReasonTemplate(item.noteReason);
        if (template !== undefined) rows.push({ key: "note:" + item.key, node: <SendNote kind="fix" label={fill(template, { max: formatThousands(item.replyTo !== undefined ? PEER_QUESTION_TEXT_MAX_CHARS : CHAT_TEXT_MAX_CHARS) })} fixLabel={chatWait.fixLabel} onFix={() => view.onFix(item)} /> });
      }
      if (item.note === "failed" && item.clientMessageId !== undefined) {
        const clientMessageId = item.clientMessageId;
        rows.push({ key: "note:" + item.key, node: <SendNote kind="failed" label={chatWait.failedLabel} retryLabel={chatWait.retryLabel} onRetry={() => view.onRetry(clientMessageId)} disabled={view.retryDisabled} /> });
      }
    }
    else if (paused !== undefined && item.event.type === "live_card" && item.event.live.errandId === paused.errandId) {
      pausedPlaced = true; // 같은 심부름은 진행 카드 하나만 보인다 (두 장이 되지 않게 붙이지 않는다)
      // 버튼, 넘기기 띠, 중고 거래, 끼어들기가 있는 진행 카드는 그대로 둔다 (끊기면 그 버튼이 비활성으로 보이고, 이어질 때 이어 쓴다)
      const live = item.event.live;
      const interactive = (live.actions?.length ?? 0) > 0 || live.handoff !== undefined || live.market !== undefined || live.interject !== undefined;
      // DR-50, DR-51: 버튼이 있는 진행 카드는 카드를 그대로 두고 버튼만 비활성 ("멈춤" 꼬리표와 끊김 줄)
      if (interactive) rows.push({ key: item.key, node: <LiveCardContainer live={live} frozen /> });
      else rows.push({ key: item.key, node: <PausedLiveCardContainer paused={paused} /> });
    } else {
      // 질문 아래 선택지 줄은 그 뒤에 내 말이 오면 이미 답한 것이다 (눌리지 않는다)
      const answer = state.items.slice(index + 1).find((later) => later.kind === "user");
      const answered = answer !== undefined;
      const node = eventNode(item.key, item.event, yongiName, item.key === revealKey, answered, view.flashKey, answer?.kind === "user" ? answer.text : undefined, answeredQuestions, closedQuestions);
      if (node) rows.push({ key: item.key, node: decision?.mode === "big" ? <MarketFoldRow big>{node}</MarketFoldRow> : node });
    }
  }
  if (paused !== undefined && !pausedPlaced) rows.push({ key: "paused:" + paused.errandId, node: <PausedLiveCardContainer paused={paused} /> });
  // 용이 자리 한 곳 (DR-90): 글이 오기 전에는 기다림 점, 글이 오면 같은 자리에서 글 말풍선, 그 아래 하는 일 한 줄. 머리, 메뉴바에는 두지 않는다
  if (state.draft !== "" || state.reply !== undefined) rows.push({ key: "draft", node: <ReplyBubble text={state.draft} speakerLabel={yongiName} waitingLabel={view.waitingLabel} /> });
  if (view.workLine !== undefined) {
    const entry = chatWait.activities[view.workLine.kind];
    rows.push({ key: "work-line", node: <WorkLine icon={entry.icon} label={entry.label} {...(view.workLine.slow ? { slowLabel: chatWait.slowLabel } : {})} {...(view.workLine.dots ? { dots: true } : {})} /> });
  }
  return rows.reverse();
}

function eventNode(key: string, event: StoredChatEvent, yongiName: string, reveal = false, answered = false, flashKey?: string, answerText?: string, answeredQuestions?: ReadonlySet<string>, closedQuestions?: ReadonlySet<string>): ReactNode {
  switch (event.type) {
    case "say":
      return <Bubble from="yongi" text={event.text} speakerLabel={yongiName} {...(reveal ? { reveal: true } : {})} />;
    case "confirm_card":
      // 확인하러 가기가 비추는 카드 (DR-93): 모든 확인 카드를 같은 모양으로 감싸 두고 테두리만 켠다 (켜고 꺼도 카드는 다시 만들어지지 않는다)
      return (
        <CardFlash on={flashKey === key}>
          {event.card.consentToken !== undefined ? <ConsentCardContainer itemKey={key} card={event.card} /> : <InfoCardContainer itemKey={key} card={event.card} />}
        </CardFlash>
      );
    case "blocked":
      return <InfoCardContainer itemKey={key} card={event.card} />;
    case "suggestion":
      return <SuggestionCardContainer itemKey={key} suggestion={event.suggestion} />;
    case "live_card":
      return <LiveCardContainer live={event.live} />;
    case "result":
      return <ResultBubbleContainer result={event} />;
    case "rating":
      return <RatingContainer itemKey={key} rating={event} />;
    case "ask_card":
      return <AskCardContainer options={event.options} answered={answered} {...(answerText !== undefined ? { answerText } : {})} />;
    case "write_card":
      return <WriteCardContainer itemKey={key} card={event.card} />;
    case "connect_card":
      return <ConnectCardContainer itemKey={key} card={event.card} />;
    case "peer_question":
      return <PeerQuoteContainer event={event} answered={answeredQuestions?.has(event.questionId) === true} closed={closedQuestions?.has(event.questionId) === true} />;
    case "write_result":
      return null; // 결과는 그 쓰기 카드가 바뀌는 것으로 보인다 (WriteCardContainer)
    default:
      return null; // errand(상태 사건)는 대화에 그리지 않는다. 먼저 제안은 단계 후반
  }
}

/**
 * 타이핑으로 드러낼 용이 말 하나의 key (motion.md, Main 보드): 화면이 뜬 뒤 목록 맨 아래에 새로 붙은 say만.
 * 처음 불러온 기록, 위로 불러온 옛 기록, 오는 중 글(draft)로 이미 보인 말은 드러내지 않는다 (같은 글을 두 번 치지 않게).
 */
function useFreshSayKey(state: ChatState | undefined): string | undefined {
  const seen = useRef<Set<string> | null>(null);
  const lastDraft = useRef("");
  const fresh = useRef<string | undefined>(undefined);
  if (state === undefined) return undefined;
  const last = state.items[state.items.length - 1];
  if (seen.current === null) {
    seen.current = new Set(state.items.map((i) => i.key));
  } else if (last !== undefined && !seen.current.has(last.key)) {
    if (last.kind === "event" && last.event.type === "say" && lastDraft.current === "") fresh.current = last.key;
    for (const i of state.items) seen.current.add(i.key);
  }
  lastDraft.current = state.draft;
  return fresh.current;
}

type MarketFolds = { plan: Map<number, FoldDecision>; /** 화면이 뜬 뒤에 새로 접힌 줄의 key (상태 글을 한 번 읽어 준다) */ fresh: Set<string> };
const NO_FOLDS: MarketFolds = { plan: new Map(), fresh: new Set() };

/**
 * 중고 접기 계획 (DR-98, market-fold.ts)과 새로 접힌 줄. 새 줄 = 이 대화를 연 뒤에 온 사건 자리의 접힌 줄: 기록을 여는 것, 위로 불러온 옛 쪽,
 * 같은 줄 글이 이어져 자리를 지키는 줄은 읽지 않는다 (사건 id가 이 대화를 열었을 때의 마지막 id보다 커야 새 줄).
 */
function useMarketFolds(state: ChatState | undefined): MarketFolds {
  const baseline = useRef<string | null>(null);
  const last = state?.lastEventId;
  // 기준은 그린 뒤에 올린다 (다시 그려도 새 줄이 새 줄로 남는다)
  useEffect(() => {
    if (last !== undefined && (baseline.current === null || last > baseline.current)) baseline.current = last;
  }, [last]);
  if (state === undefined) return NO_FOLDS;
  const plan = planMarketFolds(state);
  const base = baseline.current ?? state.lastEventId ?? "";
  if (baseline.current === null) baseline.current = base;
  const fresh = new Set<string>();
  for (const [index, decision] of plan) {
    const entry = state.items[index];
    if (decision.mode === "fold" && entry?.eventId !== undefined && entry.eventId > base) fresh.add(entry.key);
  }
  return { plan, fresh };
}

/** 내 말풍선 ("전했어요" 줄은 전해진 순간 한 번 읽어 준다: `useSendInterject`). */
function MyBubble({ text, footnote }: { text: string; footnote?: string }) {
  return <Bubble from="me" text={text} speakerLabel={home.speakerMe} {...(footnote !== undefined ? { footnote } : {})} />;
}

type MyItem = Extract<ChatItem, { kind: "user" }>;

/**
 * 내 사진 말풍선 (PhotoBubble): 누르면 그 칸부터 크게 보기. 주소를 못 불러오면 "다시 불러오기"를 눌렀을 때만
 * `GET /chat/photos/:id`로 새 서명 주소를 받는다 (자동으로 다시 하지 않는다). 방금 보낸 사진은 기기 안 사본이라 끊기지 않는다.
 */
function MyPhotosContainer({ item }: { item: MyItem }) {
  const router = useRouter();
  const { api } = useServices();
  const dispatch = useChatDispatch();
  const photos = item.photos ?? [];
  const refresh = (): void => {
    for (const photo of photos) {
      if (photo.url === null) continue;
      void api
        .call(API_ROUTES.chatPhotoGet, { params: { id: photo.id } })
        .then(({ url }) => dispatch({ type: "photoUrl", photoId: photo.id, url }))
        .catch(() => undefined);
    }
  };
  return (
    <PhotoBubble
      photos={photos.map((photo) => ({ id: photo.id, uri: photo.url, w: photo.w, h: photo.h }))}
      label={fill(photosCopy.bubbleLabelTemplate, { n: String(photos.length) })}
      expiredLabel={photosCopy.expiredLabel}
      failLabel={photosCopy.failLabel}
      retryLabel={photosCopy.retryLoadLabel}
      onOpen={(index) => router.push({ pathname: "/chat/photo/[messageId]", params: { messageId: item.clientMessageId ?? item.key, index: String(index) } })}
      onRetry={refresh}
    />
  );
}

/** 거절 이유 코드의 문구 틀 (모르는 코드는 없다) */
function fixReasonTemplate(reason: string | undefined): string | undefined {
  return reason !== undefined && reason in chatWait.rejectReasonTemplates ? chatWait.rejectReasonTemplates[reason as keyof typeof chatWait.rejectReasonTemplates] : undefined;
}

/** 2000 -> "2,000" */
function formatThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 부탁을 기다리는 한계: 대화 기록이나 사용자 정보가 늦게 와도 이만큼은 기다린다 (그 뒤에도 카드를 못 찾으면 맨 아래) */
const JUMP_POLL_MS = 150;
const JUMP_MAX_POLLS = 20;
/** 카드 자리가 아직 그려지지 않아 못 갔을 때 다시 가 보는 한계 */
const SCROLL_RETRY_MAX = 3;

/**
 * "확인하러 가기"로 온 부탁 처리 (DR-93, chat-nav-store): 그 심부름의 살아 있는 확인 카드가 보이게 스크롤하고 꽃색 테두리를 1초 켠다 (동작 줄이기면 테두리 없이, 움직임 없이 스크롤만).
 * 부탁은 결정이 난 뒤에야 지운다: 카드를 찾았거나, 카드가 이미 닫힌 것(씀, 지남)이 확인됐을 때. 기록이나 목록이 아직 없으면 (사용자 정보를 읽는 중, 카드가 안 읽은 옛 쪽에 있음) 한계(약 3초)까지 기다리고, 그래도 없으면 맨 아래로.
 */
function useConfirmJump(state: ChatState | undefined, listRef: RefObject<FlatList<Row> | null>, rowsRef: RefObject<Row[]>, retries: RefObject<number>): { flashKey: string | undefined } {
  const errandId = useChatNavStore((store) => store.confirmErrandId);
  const reduced = useReducedMotion();
  const [flashKey, setFlashKey] = useState<string | undefined>(undefined);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (errandId === undefined) return;
    let polls = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const toBottom = (): void => listRef.current?.scrollToOffset({ offset: 0, animated: !reduced });
    const settle = (): void => {
      useChatNavStore.getState().clearConfirmJump();
    };
    const attempt = (): void => {
      const current = stateRef.current;
      const rows = rowsRef.current ?? [];
      const ready = current !== undefined && rows.length > 0; // 사용자 정보를 읽는 중이면 목록은 아직 비어 있다
      if (ready) {
        const cards = current.items.filter((item) => item.kind !== "user" && item.event.type === "confirm_card" && isCardEvent(item.event) && errandIdOf(item.event) === errandId);
        const live = [...cards].reverse().find((item) => cardLife(current, item.key).life === "live");
        if (live !== undefined) {
          const index = rows.findIndex((row) => row.key === live.key);
          if (index >= 0) {
            settle();
            if (!reduced) {
              setFlashKey(live.key);
              setTimeout(() => setFlashKey(undefined), FLASH_MS);
            }
            retries.current = 0;
            listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: !reduced });
            return;
          }
        } else if (cards.length > 0) {
          // 그 심부름의 카드가 있는데 모두 닫혔다 (씀, 지남): 보일 카드가 없다
          settle();
          toBottom();
          return;
        }
      }
      polls += 1;
      if (polls >= JUMP_MAX_POLLS) {
        settle();
        toBottom();
        return;
      }
      timer = setTimeout(attempt, JUMP_POLL_MS);
    };
    timer = setTimeout(attempt, 50);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [errandId, listRef, rowsRef, retries, reduced]);
  return { flashKey };
}
