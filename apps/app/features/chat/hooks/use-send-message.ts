import { API_ROUTES, AppError, ChatEventSchema } from "@yongi/shared";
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
let lastNetworkFailure: { text: string; photoKey: string; clientMessageId: string } | undefined;

/** 말에 붙여 보내는 사진 (DR-86): 서버에 이미 올린 사진 id, 내 말풍선에 바로 그릴 것. 보내기가 실패하면 SendNote의 다시 보내기가 같은 사진 id를 다시 쓴다 */
export type SendPhotos = { ids: string[]; view: ChatItemPhoto[] };

/** 다시 보내기(SendNote)가 같은 말을 같은 clientMessageId로 보내려고 기억하는 것 (이 화면이 살아 있는 동안만, 최근 몇 개) */
const resendable = new Map<string, { text: string; photos: SendPhotos | undefined }>();
const RESENDABLE_MAX = 20;

/** 답이 이 시간 동안 사건(token, activity, 저장된 사건) 하나 없이 조용하면 끊고 못 받음으로 본다 (DR-90, SSE 연결 유지 주석은 세지 않는다: 프레임으로 오지 않는다) */
export const REPLY_SILENCE_MS = 60_000;

/** 지금 답을 쓰는 중인 요청 하나 (멈추기가 이것을 끊는다) */
type Active = { clientMessageId: string; controller: AbortController; stopped: boolean };

/**
 * 지금 답을 쓰는 중인 요청 (앱 전체에서 하나: 보내는 곳이 여럿이어도(입력창, 예시 문장) 멈추기는 이것 하나를 끊는다)
 */
let active: Active | undefined;

/** 로그아웃, 세션 거절 때 (다음 사람의 같은 글이 이전 id를 물려받지 않게). */
export function resetSendMessageState(): void {
  lastNetworkFailure = undefined;
  resendable.clear();
  active = undefined;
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

  /** 멈추기: 화면은 바로 멈춤으로, 서버에는 멈추기를 보낸다 (닿지 않아도 이 화면은 멈춘 채다). */
  const stop = useCallback(async (): Promise<void> => {
    const current = active;
    if (current === undefined || current.stopped) return;
    current.stopped = true;
    dispatch({ type: "replyStopped", clientMessageId: current.clientMessageId });
    try {
      await api.call(API_ROUTES.chatStop, { params: { clientMessageId: current.clientMessageId } });
    } catch {
      // 서버에 닿지 못해도 이 화면은 멈췄다 (서버가 답을 끝내면 기록으로 온다)
    } finally {
      current.controller.abort();
    }
  }, [api, dispatch]);

  const run = useCallback(
    async (clientMessageId: string, text: string, photos?: SendPhotos): Promise<boolean> => {
      // 앞의 답을 쓰는 중이면 먼저 멈춘다 (서버는 멈춘 답이 닫히기를 기다려 새 말을 처리한다)
      if (active !== undefined && !active.stopped) await stop();
      resendable.set(clientMessageId, { text, photos });
      while (resendable.size > RESENDABLE_MAX) resendable.delete(resendable.keys().next().value as string);
      dispatch({ type: "userSent", clientMessageId, text, atMs: Date.now(), ...(photos !== undefined ? { photos: photos.view } : {}) });
      // 보내자마자 기다림 점 (지연 없음). 지금 하는 일 한 줄은 컨테이너가 0.6초 뒤에 띄운다
      dispatch({ type: "replyStart", clientMessageId, ...(photos !== undefined && photos.ids.length > 0 ? { photo: true } : {}) });
      const batcher = createTokenBatcher((chunk) => dispatch({ type: "draftToken", text: chunk }));
      const controller = new AbortController();
      const mine: Active = { clientMessageId, controller, stopped: false };
      active = mine;
      let silence: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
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
        // 멈춘 뒤에는 글과 하는 일을 그리지 않는다 (이미 띄운 카드 같은 저장된 사건은 그대로 받는다)
        if (mine.stopped && (event.type === "token" || event.type === "activity" || event.type === "done" || event.type === "say")) return;
        if (event.type === "token") return batcher.push(event.text);
        if (event.type === "activity") return dispatch({ type: "replyActivity", kind: event.kind });
        if (event.type === "done") {
          batcher.flushNow();
          dispatch({ type: "draftClear" });
          return dispatch({ type: "replyEnd", clientMessageId });
        }
        // 저장된 말이 왔으니 토큰 초안은 그 말로 바뀐다 (겹쳐 보이지 않게 먼저 지운다)
        if (event.type === "say") {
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
        if (authFailed) {
          // Q-30: 세션이 거절되면 입력 중 글은 버린다
          dispatch({ type: "replyEnd", clientMessageId });
          dispatch({ type: "sendFailed", clientMessageId });
          api.notifyAuthRequired();
          return false;
        }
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
    [api, sse, dispatch, stop],
  );

  const send = useCallback(
    async (text: string, photos?: SendPhotos): Promise<boolean> => {
      const photoKey = photos?.ids.join(",") ?? "";
      const clientMessageId = lastNetworkFailure?.text === text && lastNetworkFailure.photoKey === photoKey ? lastNetworkFailure.clientMessageId : newClientMessageId();
      lastNetworkFailure = undefined;
      return run(clientMessageId, text, photos);
    },
    [run],
  );

  /** SendNote 다시 보내기: 같은 말을 같은 clientMessageId로 (사람이 눌렀을 때만) */
  const resend = useCallback(
    async (clientMessageId: string): Promise<boolean> => {
      const kept = resendable.get(clientMessageId);
      if (kept === undefined) return false;
      lastNetworkFailure = undefined;
      return run(clientMessageId, kept.text, kept.photos);
    },
    [run],
  );

  return Object.assign(send, { stop, resend });
}
