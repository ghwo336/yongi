import { API_ROUTES, AppError, ChatEventSchema, ChatRejectReasonSchema, PEER_QUESTION_TEXT_MAX_CHARS } from "@yongi/shared";
import { useCallback, useEffect, useRef } from "react";
import { newClientMessageId } from "../../../lib/ids";
import { useServices } from "../../../lib/services";
import { SseHttpError } from "../../../lib/sse";
import type { SseFrame } from "../../../lib/sse";
import type { ChatItemPhoto } from "../store/chat-state";
import { useDraftStore } from "../store/draft-store";
import { createTokenBatcher } from "../token-batcher";
import { useChatDispatch } from "./use-chat-state";

/**
 * 네트워크 오류로 응답을 못 받은 보내기. 같은 글을 다시 보내면 같은 clientMessageId를 쓴다 (서버가 첫 결과를 돌려주고
 * 새 말이 아니다, CLAUDE.md 9의 예외: 응답을 네트워크 오류로 못 받았을 때 같은 키로 다시 묻기). 사람이 다시 눌러야 한다.
 */
let lastNetworkFailure: { text: string; photoKey: string; clientMessageId: string; replyTo?: string } | undefined;

/** 말에 붙여 보내는 사진 (DR-86): 서버에 이미 올린 사진 id, 내 말풍선에 바로 그릴 것. 보내기가 실패하면 SendNote의 다시 보내기가 같은 사진 id를 다시 쓴다 */
export type SendPhotos = { ids: string[]; view: ChatItemPhoto[] };

/** 다시 보내기(SendNote)가 같은 말을 같은 clientMessageId로 보내려고 기억하는 것 (이 화면이 살아 있는 동안만, 최근 몇 개) */
const resendable = new Map<string, { text: string; photos: SendPhotos | undefined; replyTo?: string }>();
const RESENDABLE_MAX = 20;

/** 답이 이 시간 동안 사건(token, activity, 저장된 사건) 하나 없이 조용하면 끊고 못 받음으로 본다 (DR-90, SSE 연결 유지 주석은 세지 않는다: 프레임으로 오지 않는다) */
export const REPLY_SILENCE_MS = 60_000;

/** 멈추기 요청이 이 시간 안에 닿지 않으면 기다리지 않고 새 말을 보낸다 (네트워크가 멎어도 내 말풍선과 보내기가 막히지 않게) */
export const STOP_TIMEOUT_MS = 3_000;
const UNCONFIRMED_STOP_MAX = 20;

/**
 * 서버에 닿았는지 모르는 멈추기 (실패, 시간 초과, 60초 포기). 다음에 새 말을 보내기 전에 한 번 더 보낸다 (멱등):
 * 서버는 멈추기를 받지 못한 앞의 답을 쓰는 중이면 새 말을 거절하기(409) 때문이다. giveUp은 사람이 멈춘 것이 아니라 앱이 포기한 것이다.
 * 한계: 멈추기가 끝내 닿지 못하고 서버가 답을 끝내면 그 답은 /chat/stream 기록으로 와서 "멈췄어요" 줄 아래에 보통 답으로 보인다
 * (서버가 저장한 진짜 답이고, 사건에 어느 말의 답인지 적혀 있지 않아 앱이 가려내지 못한다).
 */
const unconfirmedStops = new Map<string, { giveUp: boolean }>();
/** 보내는 중인 멈추기 (새 말은 이것이 끝나기를 3초까지 기다린다) */
const stopping = new Map<string, Promise<boolean>>();

/** 지금 답을 쓰는 중인 요청 하나 (멈추기가 이것을 끊는다) */
type Active = { clientMessageId: string; controller: AbortController; stopped: boolean };

/**
 * 지금 답을 쓰는 중인 요청 (앱 전체에서 하나: 보내는 곳이 여럿이어도(입력창, 예시 문장) 멈추기는 이것 하나를 끊는다)
 */
let active: Active | undefined;

/** 서버가 말을 거절하며 준 이유 코드 중 앱이 아는 것 (shared ChatRejectReason). 거절 응답이 아니거나 모르는 코드면 없다 */
function rejectReasonOf(error: unknown): string | undefined {
  const reason = error instanceof SseHttpError ? error.reason : error instanceof AppError ? error.reason : undefined;
  const known = ChatRejectReasonSchema.safeParse(reason);
  return known.success ? known.data : undefined;
}

/** 로그아웃, 세션 거절 때 (다음 사람의 같은 글이 이전 id를 물려받지 않게). */
export function resetSendMessageState(): void {
  lastNetworkFailure = undefined;
  resendable.clear();
  unconfirmedStops.clear();
  stopping.clear();
  active = undefined;
  useDraftStore.getState().setReplyTo(undefined);
}

/**
 * 말 보내기 (`POST /chat/messages`, 응답은 이 요청의 SSE). 내 말풍선과 답 기다림(점)은 바로 그리고(clientMessageId), 토큰은 프레임마다 묶어
 * 용이 말 초안(draft)으로 늘려 그린다. activity 사건은 지금 하는 일 한 줄, 저장된 사건(id 줄)은 대화 캐시에 넣는다 (eventId로 멱등, 스트림과 겹쳐도 한 번).
 * 저장된 말(say)이 오면 초안은 지운다. 60초 동안 사건이 없거나 실패하면 내 말풍선 아래 "답을 받지 못했어요 · 다시 보내기"를 띄운다:
 * 다시 보내기는 사람이 눌러야 하고 같은 clientMessageId로 보낸다 (자동으로 다시 보내지 않는다. 응답을 네트워크 오류로 못 받았을 때 같은 키로 한 번 다시 묻는 예외는 CLAUDE.md 9 그대로).
 * 멈추기(`stop`): 서버에 멈추기를 보내고(`POST /chat/messages/:id/stop`) 쓰던 글을 지우고 "멈췄어요". 이미 띄운 카드는 그대로 (카드는 사람이 눌러야 움직인다).
 * 답을 쓰는 중에 새 말을 보내면 앞의 답을 멈추고(위와 같다) 새 말을 보낸다: 서버가 멈춘 답이 닫히기를 기다려 준다.
 * 세션이 거절되면(401) onAuthRequired. 화면이 사라지면 진행 중인 요청을 끊는다.
 */
export function useSendMessage() {
  const { api, sse } = useServices();
  const dispatch = useChatDispatch();
  const controllers = useRef(new Set<AbortController>());

  useEffect(() => {
    const open = controllers.current;
    return () => {
      for (const controller of open) controller.abort();
      open.clear();
    };
  }, []);

  /** 멈추기를 서버에 보낸다 (3초 안에 닿지 않으면 포기하고 "닿았는지 모름"으로 기억한다). 닿았으면 참 */
  const sendStop = useCallback(
    (clientMessageId: string, giveUp: boolean): Promise<boolean> => {
      const existing = stopping.get(clientMessageId);
      if (existing !== undefined) return existing;
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("stop timeout"));
        }, STOP_TIMEOUT_MS);
      });
      const request = api.call(API_ROUTES.chatStop, { params: { clientMessageId }, ...(giveUp ? { query: { giveUp: "1" as const } } : {}), signal: controller.signal });
      const attempt = Promise.race([request, timeout])
        .then(() => {
          unconfirmedStops.delete(clientMessageId);
          return true;
        })
        .catch(() => {
          unconfirmedStops.delete(clientMessageId);
          unconfirmedStops.set(clientMessageId, { giveUp });
          while (unconfirmedStops.size > UNCONFIRMED_STOP_MAX) unconfirmedStops.delete(unconfirmedStops.keys().next().value as string);
          return false;
        })
        .finally(() => {
          if (timer !== undefined) clearTimeout(timer);
          stopping.delete(clientMessageId);
        });
      request.catch(() => undefined); // 시간 초과 뒤에 늦게 실패해도 처리되지 않은 거절이 되지 않게
      stopping.set(clientMessageId, attempt);
      return attempt;
    },
    [api],
  );

  /** 지금 쓰는 답을 이 화면에서 바로 멈춘다 (서버에 닿았는지와 상관없이 "멈췄어요"가 되고 쓰던 연결은 끊긴다) */
  const haltLocally = useCallback(
    (current: Active): void => {
      current.stopped = true;
      dispatch({ type: "replyStopped", clientMessageId: current.clientMessageId });
      current.controller.abort();
    },
    [dispatch],
  );

  /** 멈추기: 화면은 바로 멈춤으로, 서버에는 멈추기를 보낸다 (닿지 못해도 이 화면은 멈춘 채다). */
  const stop = useCallback(async (): Promise<void> => {
    const current = active;
    if (current === undefined || current.stopped) return;
    haltLocally(current);
    await sendStop(current.clientMessageId, false);
  }, [haltLocally, sendStop]);

  const run = useCallback(
    async (clientMessageId: string, text: string, photos?: SendPhotos): Promise<boolean> => {
      // 앞의 답을 쓰는 중이면 이 화면에서 바로 멈춘다 (서버는 멈춘 답이 닫히기를 기다려 새 말을 처리한다). 서버에 닿았는지는 아래에서 짧게만 기다린다
      const halted = active !== undefined && !active.stopped ? active : undefined;
      if (halted !== undefined) haltLocally(halted);
      resendable.set(clientMessageId, { text, photos });
      while (resendable.size > RESENDABLE_MAX) resendable.delete(resendable.keys().next().value as string);
      dispatch({ type: "userSent", clientMessageId, text, atMs: Date.now(), ...(photos !== undefined ? { photos: photos.view } : {}) });
      // 보내자마자 기다림 점 (지연 없음). 지금 하는 일 한 줄은 컨테이너가 0.6초 뒤에 띄운다
      dispatch({ type: "replyStart", clientMessageId, ...(photos !== undefined && photos.ids.length > 0 ? { photo: true } : {}) });
      // 내 말풍선을 먼저 그린 뒤에 앞 답의 멈추기가 서버에 닿기를 기다린다 (최대 3초, 닿지 않아도 보낸다). 앞서 닿았는지 모르는 멈추기도 한 번 더 보낸다
      // (그렇지 않으면 서버가 아직 앞의 답을 쓰는 중으로 보고 새 말을 거절한다). 이 말 자신의 키는 멈추기를 다시 보내지 않고 진행 중인 것만 기다린다
      const toStop = new Map<string, boolean>();
      if (halted !== undefined) toStop.set(halted.clientMessageId, false);
      for (const [id, entry] of unconfirmedStops) if (id !== clientMessageId && !toStop.has(id)) toStop.set(id, entry.giveUp);
      unconfirmedStops.delete(clientMessageId);
      await Promise.all([...[...toStop].map(([id, giveUp]) => sendStop(id, giveUp)), ...(stopping.has(clientMessageId) ? [stopping.get(clientMessageId)] : [])]);
      const batcher = createTokenBatcher((chunk) => dispatch({ type: "draftToken", text: chunk }));
      const controller = new AbortController();
      const mine: Active = { clientMessageId, controller, stopped: false };
      active = mine;
      let silence: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      let serverError: string | undefined;
      /** 답이 끝났다는 신호(done, 저장된 say)를 받았나. 그것 없이 정상으로 닫힌 스트림은 실패다 */
      let finished = false;
      const armSilence = (): void => {
        if (silence !== undefined) clearTimeout(silence);
        silence = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, REPLY_SILENCE_MS);
      };
      const onFrame = (frame: SseFrame): void => {
        armSilence();
        let json: unknown;
        try {
          json = JSON.parse(frame.data);
        } catch {
          return;
        }
        const parsed = ChatEventSchema.safeParse(json);
        if (!parsed.success) return;
        const event = parsed.data;
        // 멈춘 뒤에는 아무것도 그리지 않는다 (DR-94): 글, 하는 일, 그리고 멈춘 뒤에 도착한 카드까지. 서버도 멈춘 뒤 끝난 도구의 카드는 닫고 보내지 않는다.
        // 멈추기 전에 이미 그린 카드는 그대로 남는다 (카드는 사람이 눌러야 움직인다)
        if (mine.stopped) return;
        if (event.type === "token") return batcher.push(event.text);
        if (event.type === "activity") return dispatch({ type: "replyActivity", kind: event.kind });
        // 서버가 첫 프레임 뒤의 실패를 알렸다 (error 사건, 저장하지 않는다): 연결이 곧 닫힌다. 코드는 남기고 같은 "답을 받지 못했어요"
        if (event.type === "error") {
          serverError = event.code;
          return;
        }
        if (event.type === "done" && event.stopped === true) {
          // 사람이 멈추지 않았는데 서버가 멈춘 답으로 끝냈다 (다른 곳에서 멈춤): 멈춤으로 보인다
          finished = true;
          batcher.cancel();
          dispatch({ type: "draftClear" });
          return dispatch({ type: "replyStopped", clientMessageId });
        }
        if (event.type === "done") {
          finished = true;
          batcher.flushNow();
          dispatch({ type: "draftClear" });
          return dispatch({ type: "replyEnd", clientMessageId });
        }
        // 저장된 말이 왔으니 토큰 초안은 그 말로 바뀐다 (겹쳐 보이지 않게 먼저 지운다)
        if (event.type === "say") {
          finished = true;
          batcher.cancel();
          dispatch({ type: "draftClear" });
          dispatch({ type: "replyEnd", clientMessageId });
        } else dispatch({ type: "replyBeat" });
        // 저장된 사건은 SSE 프레임의 id가 eventId
        if (frame.id !== undefined) dispatch({ type: "event", eventId: frame.id, event });
      };
      controllers.current.add(controller);
      let contextErrandId: string | undefined;
      try {
        // 상세에서 "말하기"로 왔으면 다음 메시지 하나에만 그 심부름을 붙이고 지운다 (conversation.md "맥락 붙여 보내기")
        // 보내기가 서버에 닿을 때까지는 지우지 않는다 (실패하면 다시 보낼 때도 붙는다)
        contextErrandId = useDraftStore.getState().contextErrandId;
        const request = api.streamRequest(API_ROUTES.chatMessages, {
          body: { text, clientMessageId, ...(photos !== undefined ? { photoIds: photos.ids } : {}), ...(contextErrandId !== undefined ? { contextErrandId } : {}) },
          idempotencyKey: clientMessageId,
        });
        armSilence();
        await sse({ ...request, signal: controller.signal }, onFrame);
        if (serverError !== undefined) {
          batcher.cancel();
          dispatch({ type: "draftClear" });
          dispatch({ type: "replyFailed", clientMessageId, code: serverError });
          return false;
        }
        if (!finished && !mine.stopped) {
          // done도 저장된 say도 없이 정상으로 닫혔다 (끊긴 것을 정상으로 닫은 중간 장치, 옛 서버): 답을 받지 못한 것이다. 같은 키로 사람이 다시 보낼 수 있다
          batcher.cancel();
          dispatch({ type: "draftClear" });
          dispatch({ type: "replyFailed", clientMessageId });
          lastNetworkFailure = { text, photoKey: photos?.ids.join(",") ?? "", clientMessageId };
          return false;
        }
        if (contextErrandId !== undefined && useDraftStore.getState().contextErrandId === contextErrandId) useDraftStore.getState().setContextErrandId(undefined);
        batcher.flushNow();
        dispatch({ type: "draftClear" });
        dispatch({ type: "replyEnd", clientMessageId });
        resendable.delete(clientMessageId);
        return true;
      } catch (error) {
        if (mine.stopped) return false; // 멈춤: 줄은 이미 그렸다 (멈추기가 끊은 요청)
        if (controller.signal.aborted && !timedOut) return false; // 화면이 사라짐
        batcher.cancel();
        dispatch({ type: "draftClear" });
        const authFailed = (error instanceof SseHttpError && error.status === 401) || (error instanceof AppError && error.code === "AUTH_REQUIRED");
        // 서버가 같은 거절 이유 코드를 줬다 (DR-94: 말이 너무 김 등): 같은 말을 다시 보내도 같은 거절이라 "고쳐 쓰기". 모르는 코드는 아래 보통 실패 ("다시 보내기")
        const reason = rejectReasonOf(error);
        if (reason !== undefined) {
          dispatch({ type: "replyRejected", clientMessageId, reason });
          return false;
        }
        if (authFailed) {
          // Q-30: 세션이 거절되면 입력 중 글은 버린다
          dispatch({ type: "replyEnd", clientMessageId });
          dispatch({ type: "sendFailed", clientMessageId });
          api.notifyAuthRequired();
          return false;
        }
        // 60초 조용함: 서버는 아직 쓰고 있을 수 있다. 쓰는 걸 멈추라고 알린다 (giveUp: 사람이 멈춘 게 아니라서 같은 키로 다시 보내면 다시 답한다). 닿지 않으면 다음 새 말 전에 다시 보낸다
        if (timedOut) void sendStop(clientMessageId, true);
        // 60초 조용함이나 보내기 실패: 내 말풍선 아래 "답을 받지 못했어요 · 다시 보내기" (같은 clientMessageId, 글을 입력칸에 되돌리지 않는다)
        dispatch({ type: "replyFailed", clientMessageId });
        const serverAnswered = error instanceof SseHttpError || error instanceof AppError;
        if (!serverAnswered) lastNetworkFailure = { text, photoKey: photos?.ids.join(",") ?? "", clientMessageId };
        return false;
      } finally {
        if (silence !== undefined) clearTimeout(silence);
        controllers.current.delete(controller);
        if (active === mine) active = undefined;
      }
    },
    [api, sse, dispatch, haltLocally, sendStop],
  );

  /**
   * 상대 물음에 하는 답 (`POST /chat/messages`의 `replyTo`, DR-102). 모델이 답하지 않으니 기다림 점, 하는 일 줄, 멈추기가 없다: 응답은 `done` 하나다.
   * 내 말풍선은 바로 그리고, 응답이 `done`으로 끝나면(전해졌다) 확정해서 인용 카드가 "전했어요"가 된다. 앞서 답을 쓰는 중인 다른 말은 건드리지 않는다.
   * MARKET_QUESTION_CLOSED(닫혔거나 바뀐 물음)는 같은 말을 다시 보내도 같아서 "다시 보내기" 없이 한 줄만 붙인다. 그 밖의 실패는 보통 말처럼 "다시 보내기" (같은 clientMessageId, 사람이 누를 때만).
   */
  const runReply = useCallback(
    async (clientMessageId: string, text: string, replyTo: string): Promise<boolean> => {
      resendable.set(clientMessageId, { text, photos: undefined, replyTo });
      while (resendable.size > RESENDABLE_MAX) resendable.delete(resendable.keys().next().value as string);
      dispatch({ type: "userSent", clientMessageId, text, atMs: Date.now(), replyTo });
      // 상대에게 가는 글이라 물음과 같은 300자까지: 넘으면 서버에 보내지 않고 같은 "말이 너무 길어요 + 고쳐 쓰기" (서버도 같은 한도로 거절한다)
      if (Array.from(text).length > PEER_QUESTION_TEXT_MAX_CHARS) {
        dispatch({ type: "replyRejected", clientMessageId, reason: "too_long" });
        resendable.delete(clientMessageId);
        return false;
      }
      const controller = new AbortController();
      controllers.current.add(controller);
      let timedOut = false;
      let finished = false;
      let serverError: string | undefined;
      const silence = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REPLY_SILENCE_MS);
      try {
        const request = api.streamRequest(API_ROUTES.chatMessages, { body: { text, clientMessageId, replyTo }, idempotencyKey: clientMessageId });
        await sse({ ...request, signal: controller.signal }, (frame) => {
          let json: unknown;
          try {
            json = JSON.parse(frame.data);
          } catch {
            return;
          }
          const parsed = ChatEventSchema.safeParse(json);
          if (!parsed.success) return;
          if (parsed.data.type === "done") finished = true;
          else if (parsed.data.type === "error") serverError = parsed.data.code;
        });
        if (serverError !== undefined || !finished) {
          dispatch({ type: "replyFailed", clientMessageId, ...(serverError !== undefined ? { code: serverError } : {}) });
          if (serverError === undefined) lastNetworkFailure = { text, photoKey: "", clientMessageId, replyTo };
          return false;
        }
        dispatch({ type: "sentOk", clientMessageId });
        resendable.delete(clientMessageId);
        return true;
      } catch (error) {
        if (controller.signal.aborted && !timedOut) return false; // 화면이 사라짐
        const code = error instanceof SseHttpError ? error.code : error instanceof AppError ? error.code : undefined;
        const status = error instanceof SseHttpError ? error.status : undefined;
        if (status === 401 || code === "AUTH_REQUIRED") {
          dispatch({ type: "sendFailed", clientMessageId });
          api.notifyAuthRequired();
          return false;
        }
        const reason = rejectReasonOf(error);
        if (reason !== undefined) {
          dispatch({ type: "replyRejected", clientMessageId, reason });
          resendable.delete(clientMessageId);
          return false;
        }
        if (code === "MARKET_QUESTION_CLOSED") {
          // 닫힌 물음에 한 답 (DR-105): 말풍선 아래 한 줄, 답하는 중 띠를 걷고, 인용 카드는 closed 모양이 된다 (replyClosed)
          if (useDraftStore.getState().replyTo?.questionId === replyTo) useDraftStore.getState().setReplyTo(undefined);
          dispatch({ type: "replyClosed", clientMessageId });
          resendable.delete(clientMessageId);
          return false;
        }
        dispatch({ type: "replyFailed", clientMessageId });
        if (!(error instanceof SseHttpError || error instanceof AppError)) lastNetworkFailure = { text, photoKey: "", clientMessageId, replyTo };
        return false;
      } finally {
        clearTimeout(silence);
        controllers.current.delete(controller);
      }
    },
    [api, sse, dispatch],
  );

  const send = useCallback(
    async (text: string, photos?: SendPhotos): Promise<boolean> => {
      const photoKey = photos?.ids.join(",") ?? "";
      const clientMessageId = lastNetworkFailure?.text === text && lastNetworkFailure.photoKey === photoKey && lastNetworkFailure.replyTo === undefined ? lastNetworkFailure.clientMessageId : newClientMessageId();
      lastNetworkFailure = undefined;
      return run(clientMessageId, text, photos);
    },
    [run],
  );

  /** 상대 물음에 답을 보낸다 (replyTo = 인용 카드의 questionId). 네트워크 오류로 못 받은 같은 글이면 같은 clientMessageId (CLAUDE.md 9의 예외) */
  const reply = useCallback(
    async (text: string, replyTo: string): Promise<boolean> => {
      const clientMessageId = lastNetworkFailure?.text === text && lastNetworkFailure.replyTo === replyTo ? lastNetworkFailure.clientMessageId : newClientMessageId();
      lastNetworkFailure = undefined;
      return runReply(clientMessageId, text, replyTo);
    },
    [runReply],
  );

  /** SendNote 다시 보내기: 같은 말을 같은 clientMessageId로 (사람이 눌렀을 때만) */
  const resend = useCallback(
    async (clientMessageId: string): Promise<boolean> => {
      const kept = resendable.get(clientMessageId);
      if (kept === undefined) return false;
      lastNetworkFailure = undefined;
      return kept.replyTo !== undefined ? runReply(clientMessageId, kept.text, kept.replyTo) : run(clientMessageId, kept.text, kept.photos);
    },
    [run, runReply],
  );

  return Object.assign(send, { stop, resend, reply });
}
