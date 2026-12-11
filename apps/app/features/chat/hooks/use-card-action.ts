import { useQueryClient } from "@tanstack/react-query";
import { AppError } from "@yongi/shared";
import type { AppRoute, CardAction, ConfirmCard } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { Keyboard } from "react-native";
import { useServices } from "../../../lib/services";
import { useConnectGoogle } from "../../services/hooks/use-service-list";
import { useDealAction } from "../../market/hooks/use-market";
import { useAcceptSuggestion, useAnswer, useCancel, useSubscriptionCancel, useConfirm, useDecline, useDismissSuggestion, useHandoff, useHangup, usePausePrepare, useRate, useResume } from "../../errands/hooks/use-errand-actions";
import { useOnlineStore } from "../../net/use-online";
import { useSignStore } from "../../sign/sign-store";
import { emptyChatState } from "../store/chat-state";
import type { ChatState } from "../store/chat-state";
import { chatKey, useChatDispatch } from "./use-chat-state";
import { useSendMessage } from "./use-send-message";
import { useWriteConfirm, useWriteDecline } from "./use-write-actions";

/** 누른 버튼: 어느 카드의 어느 버튼인가, 카드에 남길 글, 카드가 가진 확인 토큰 */
export type CardPress = {
  cardKey: string;
  button: string;
  label: string;
  card?: Pick<ConfirmCard, "consentToken">;
  /** 먼저 제안 카드의 제안 id (accept, dismiss가 부르는 경로) */
  suggestionId?: string;
  /** 통화 진행 카드 버튼(hangup, handoff)이 부르는 통화 */
  callRef?: string;
  /** 환불 전화 확인: 켠 말해도 되는 것의 key (confirm 때만 서버로 간다) */
  shared?: string[];
  /** 매물 초안 "올려 줘": 카드에서 올린 사진 id (confirm 때만 서버로 간다, DR-89) */
  photoIds?: string[];
};

/** 서버나 파우치를 부르는 종류 (끊김이면 못 누른다). `focus`, `open`, `dial`은 서버를 부르지 않는다 (conversation.md "보내기"). */
const CALLS_SERVER: ReadonlySet<CardAction["do"]> = new Set(["confirm", "decline", "send", "resume", "rate", "cancel", "unpause", "answer", "pick", "hangup", "handoff", "accept", "dismiss", "market", "connect", "write_confirm", "write_decline"]);

export const callsServer = (action: CardAction): boolean => CALLS_SERVER.has(action.do);

/** 화면이 있는 목적지 (AVAILABLE_TABS처럼, 화면이 생기는 단계에서 더한다). 나머지는 눌러도 열지 않는다 */
const ROUTES_WITH_SCREEN: ReadonlySet<AppRoute> = new Set<AppRoute>(["me/topup", "errands/[id]", "grant/[serviceId]", "market/dispute/[id]", "market/not-met/[id]", "me/market", "verify-identity"]);

/** `open`의 `to`를 expo-router 경로와 칸 값으로 (structure.md "대화 카드" 표). 동적 칸이 있는데 `id`가 없으면 열지 않는다 (서버 버그). */
export function routeFor(to: AppRoute, id: string | undefined): { pathname: string; params?: Record<string, string> } | undefined {
  if (!ROUTES_WITH_SCREEN.has(to)) return undefined;
  const slot = /\[([A-Za-z]+)\]/.exec(to)?.[1];
  if (slot === undefined) return { pathname: "/" + to };
  if (id === undefined || id === "") return undefined;
  return { pathname: "/" + to, params: { [slot]: id } };
}

/**
 * 카드 버튼의 `CardAction` 실행 한 곳 (structure.md "대화 카드" 표). 화면마다 버튼 동작을 따로 정하지 않는다.
 * 눌린 버튼 하나만 busy, 결과가 오면 푼다. 결제와 전화는 자동으로 다시 하지 않는다 (CLAUDE.md 9): 서버가 오류로 답했거나
 * 네트워크 오류가 두 번이면 카드는 살아 있는 채로 busy만 풀고, 사람이 다시 누르면 같은 키로 다시 한다.
 * 만든 종류: confirm, decline, focus, send, open, resume, rate, cancel, unpause. answer, pick, hangup, handoff, dial, accept, dismiss.
 */
export function useCardAction(errandId: string) {
  const { haptics, links } = useServices();
  const queryClient = useQueryClient();
  const router = useRouter();
  const dispatch = useChatDispatch();
  const confirm = useConfirm();
  const decline = useDecline();
  const resume = useResume();
  const rate = useRate();
  const cancel = useCancel();
  const cancelSubscription = useSubscriptionCancel();
  const pausePrepare = usePausePrepare();
  const answer = useAnswer();
  const hangup = useHangup();
  const handoff = useHandoff();
  const deal = useDealAction();
  const acceptSuggestion = useAcceptSuggestion();
  const dismissSuggestion = useDismissSuggestion();
  const send = useSendMessage();
  const googleConnect = useConnectGoogle();
  const writeConfirm = useWriteConfirm();
  const writeDecline = useWriteDecline();

  return useCallback(
    async (action: CardAction, press: CardPress): Promise<void> => {
      const state = queryClient.getQueryData<ChatState>(chatKey) ?? emptyChatState;
      if (state.busy !== undefined) return; // 두 번 눌러도 한 번, 다른 버튼이 진행 중이면 못 누른다
      if (CALLS_SERVER.has(action.do) && !useOnlineStore.getState().online) return;
      if (action.do !== "focus") Keyboard.dismiss(); // 카드를 누르면 키보드는 내린다
      const base = { key: press.cardKey, errandId, button: press.button, label: press.label };
      const end = (outcome: "used" | "expired" | "live" | "keep"): void => dispatch({ type: "pressEnd", key: press.cardKey, outcome });

      if ((action.do === "hangup" || action.do === "handoff") && (press.callRef === undefined || press.callRef === "")) return; // 통화를 모르면 보내지 않는다
      switch (action.do) {
        case "focus":
          return; // 카드는 살아 있다. 입력칸 초점은 Composer가 초점 신호를 받는 prop이 생기면 잇는다
        case "open": {
          const target = routeFor(action.to, action.id);
          if (target === undefined) return; // 화면이 아직 없거나 칸 값이 없다: 눌린 글을 남기지 않는다
          dispatch({ type: "pressed", ...base, busy: false });
          router.push(target as Parameters<typeof router.push>[0]);
          return;
        }
        case "send":
          dispatch({ type: "pressed", ...base, busy: false });
          end("used");
          void send(action.text);
          return;
        case "confirm": {
          const consentToken = press.card?.consentToken;
          if (consentToken === undefined) return;
          haptics.impactLight();
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            const result = await confirm({ errandId, consentToken, ...(press.shared !== undefined ? { shared: press.shared } : {}), ...(press.photoIds !== undefined && press.photoIds.length > 0 ? { photoIds: press.photoIds } : {}) });
            switch (result.next) {
              case "sign": {
                // 서명 창 동안 이 버튼은 busy로 남고, 결과는 sign 화면이 대화 상태에 알린다
                useSignStore.getState().begin({ step: result.step, complete: { kind: "errand", errandId } });
                router.push("/sign");
                return;
              }
              case "grant":
                end("keep");
                router.push({ pathname: "/grant/[serviceId]", params: { serviceId: result.serviceId } });
                return;
              case "blocked":
                dispatch({ type: "localCard", event: { type: "blocked", errandId, code: result.code, card: result.card, ...(result.serviceId !== undefined ? { serviceId: result.serviceId } : {}) } });
                end("keep");
                return;
              case "new_card":
                dispatch({ type: "localCard", event: { type: "confirm_card", card: result.card } });
                end("expired");
                return;
              case "call_started":
              case "call_scheduled":
              case "done":
                end("used");
                return;
            }
          } catch {
            // 서버가 오류로 답했거나 응답을 두 번 못 받았다: 카드는 그대로, 자동으로 다시 하지 않는다
            end("live"); // 오류 종류와 상관없이 busy는 푼다
            return;
          }
          return;
        }
        case "decline": {
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await decline(errandId);
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "resume": {
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            const result = await resume(errandId);
            dispatch({ type: "localCard", event: { type: "confirm_card", card: result.card } });
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "rate": {
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await rate(errandId, action.face);
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "cancel": {
          const consentToken = press.card?.consentToken;
          if (consentToken === undefined) return;
          haptics.impactLight();
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            // 구독 그만두기 카드는 구독 경로로 (심부름 취소 경로가 아니다)
            if (action.subscriptionId !== undefined) await cancelSubscription({ subscriptionId: action.subscriptionId, consentToken });
            else await cancel({ errandId, consentToken });
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "answer":
        case "pick": {
          // 고르는 줄: 고른 글을 내 말풍선으로 바로 그리고 answer로 보낸다 (돈이 나가지 않는 고르기라 진동 없음).
          // 말풍선은 보내기와 같은 길: 같은 줄을 다시 누르면 같은 clientMessageId라 새 말풍선 없이 다시 보내는 중이 되고, 실패하면 실패 표시
          const pickId = action.do === "pick" ? "pick:" + errandId + ":" + action.optionId + (action.seatClass !== undefined ? ":" + action.seatClass : "") + (action.slot !== undefined ? "@" + action.slot : "") : undefined;
          if (action.do === "pick" && pickId !== undefined) dispatch({ type: "userSent", clientMessageId: pickId, text: action.text });
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await answer(errandId, action.optionId, action.do === "answer" ? action.questionId : undefined, action.do === "pick" ? action.seatClass : undefined, action.do === "pick" ? action.slot : undefined);
            if (pickId !== undefined) dispatch({ type: "sentOk", clientMessageId: pickId });
            end("used");
          } catch {
            if (pickId !== undefined) dispatch({ type: "sendFailed", clientMessageId: pickId });
            end("live");
          }
          return;
        }
        case "hangup": {
          // "그만 기다릴래": 확인 창 없이 한 번. 끊음 확인은 서버가 스트림으로 알린다
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await hangup(press.callRef ?? "");
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "handoff": {
          haptics.impactLight();
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await handoff(press.callRef ?? "");
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "accept": {
          // 먼저 제안 "잡아 줘": 서버가 심부름을 만들고 확인 카드는 스트림으로 온다
          if (press.suggestionId === undefined) return;
          haptics.impactLight();
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await acceptSuggestion(press.suggestionId);
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "dismiss": {
          // 먼저 제안 "괜찮아", "나중에": 204 뒤 그 카드를 목록에서 뺀다
          if (press.suggestionId === undefined) return;
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await dismissSuggestion(press.suggestionId);
            dispatch({ type: "removeSuggestion", id: press.suggestionId });
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        case "market": {
          // 중고 거래 버튼 (건넸어, 받았어, 못 받았어, 별점, 내리기): 서명 없이 서버를 부르고 서버가 상태를 바꾼다. 돈이 나가는 누름은 "이걸로 살래"(confirm) 하나뿐
          if (action.op === "photos") return; // 사진 고르기는 카드의 사진 줄이 한다
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            if (action.op === "handed" && action.dealId !== undefined) await deal.handed(action.dealId);
            else if (action.op === "received" && action.dealId !== undefined) await deal.received(action.dealId);
            else if (action.op === "not_received" && action.dealId !== undefined) await deal.notReceived(action.dealId);
            else if (action.op === "rate" && action.dealId !== undefined && action.stars !== undefined) await deal.rate(action.dealId, action.stars);
            else if (action.op === "withdraw" && action.listingId !== undefined) await deal.withdrawListing(action.listingId);
            else if (action.op === "withdraw" && action.wantId !== undefined) await deal.withdrawWant(action.wantId);
            else {
              end("live"); // 필요한 값이 없다: 보내지 않는다
              return;
            }
            end("used");
          } catch (error) {
            // 건네기 전에 받았어 (DR-106): 카드는 그대로, 버튼 아래에 이유 한 줄 (빨강 아님). 판매자가 건넸어를 누르면 알려 준다
            if (action.op === "received" && error instanceof AppError && error.code === "MARKET_DEAL_NOT_HANDED") dispatch({ type: "cardNotice", key: press.cardKey, notice: "not_handed" });
            end("live");
          }
          return;
        }
        case "dial": {
          // 전화 앱으로 걸기: 앱이 거는 것이 아니다. 번호는 서버가 준 가게 번호이고 OS 전화 앱이 연다. 카드는 살아 있다 (다시 걸 수 있게)
          void links.openTel(action.number).catch(() => undefined);
          return;
        }
        case "unpause": {
          haptics.impactLight();
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            const step = await pausePrepare(false);
            useSignStore.getState().begin({ step, complete: { kind: "pause", errandId } });
            router.push("/sign");
          } catch {
            // POUCHI_BUSY 같은 거절은 sign 화면을 열지 않고 카드를 그대로 둔다 (pouchi-sign.md)
            end("live");
          }
          return;
        }
        case "connect": {
          // 만료된 구글 연결 "다시 연결" (calendar-expired.md), "권한 더 주기"(level read_write, 증분 동의): 구글 창이 떠 있는 동안 busy, 창을 닫거나 실패하면 카드 그대로 busy만 푼다. 1차는 구글 캘린더만
          if (action.serviceId !== "google-calendar") return;
          dispatch({ type: "pressed", ...base, busy: true });
          end((await googleConnect.connect(action.level)) ? "used" : "live");
          return;
        }
        case "write_confirm": {
          // 쓰기 확인 카드 "만들기"(와 실패, 결과 모름 뒤의 "다시 만들기"): 서버가 토큰을 검사하고 저장된 내용으로만 쓴다. 보낼 내용은 보내지 않는다.
          // 서버가 오류로 답했거나 응답을 두 번 못 받았으면 카드는 그대로, 자동으로 다시 하지 않는다 (사람이 다시 누르면 같은 키로 같은 쓰기)
          const consentToken = press.card?.consentToken;
          if (consentToken === undefined) return;
          haptics.impactLight();
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            const result = await writeConfirm({ writeId: errandId, consentToken });
            // 결과는 응답으로 먼저 그린다 (같은 사건이 스트림으로 오면 가장 나중 것이 이긴다). 실행 중이면 다른 누름이 끝내고 스트림이 알린다
            if (result.state !== "executing") dispatch({ type: "localCard", event: { type: "write_result", result } });
            end("live");
          } catch (error) {
            // 서버가 만료, 이미 쓴 확인, 거절된 카드로 답했다: 이 카드로는 쓸 수 없다 (지남). 그 밖에는 카드 그대로
            end(error instanceof AppError && (error.code === "CONSENT_EXPIRED" || error.code === "CONSENT_USED" || error.code === "CONSENT_INVALID" || error.code === "NOT_FOUND") ? "expired" : "live");
          }
          return;
        }
        case "write_decline": {
          // "고칠래"(edit), "그만", "알겠어": 카드는 씀 모양. edit이면 서버가 "어떻게 고칠까용?"을 말한다
          dispatch({ type: "pressed", ...base, busy: true });
          try {
            await writeDecline({ writeId: errandId, ...(action.reason !== undefined ? { reason: action.reason } : {}) });
            end("used");
          } catch {
            end("live");
          }
          return;
        }
        default:
          return;
      }
    },
    [queryClient, dispatch, router, haptics, links, confirm, decline, resume, rate, cancel, cancelSubscription, pausePrepare, answer, hangup, handoff, acceptSuggestion, dismissSuggestion, deal, send, googleConnect.connect, writeConfirm, writeDecline, errandId],
  );
}
