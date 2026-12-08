import { API_ROUTES, AppError, ChatEventSchema } from "@yongi/shared";
import { useCallback, useEffect, useRef } from "react";
import { newClientMessageId } from "../../../lib/ids";
import { useServices } from "../../../lib/services";
import { SseHttpError } from "../../../lib/sse";
import type { SseFrame } from "../../../lib/sse";
import type { ChatItemPhoto } from "../store/chat-state";
import { useDraftStore } from "../store/draft-store";
import { usePhotoTrayStore } from "../store/photo-tray-store";
import type { TrayItem } from "../store/photo-tray-store";
import { createTokenBatcher } from "../token-batcher";
import { useChatDispatch } from "./use-chat-state";

/**
 * 네트워크 오류로 응답을 못 받은 보내기. 같은 글을 다시 보내면 같은 clientMessageId를 쓴다 (서버가 첫 결과를 돌려주고
 * 새 말이 아니다, CLAUDE.md 9의 예외: 응답을 네트워크 오류로 못 받았을 때 같은 키로 다시 묻기). 사람이 다시 눌러야 한다.
 */
let lastNetworkFailure: { text: string; photoKey: string; clientMessageId: string } | undefined;

/** 말에 붙여 보내는 사진 (DR-86): 서버에 이미 올린 사진 id, 내 말풍선에 바로 그릴 것, 실패하면 미리 보기에 되돌릴 칸 */
export type SendPhotos = { ids: string[]; view: ChatItemPhoto[]; restore: TrayItem[] };

/** 로그아웃, 세션 거절 때 (다음 사람의 같은 글이 이전 id를 물려받지 않게). */
export function resetSendMessageState(): void {
  lastNetworkFailure = undefined;
}

/**
 * 말 보내기 (`POST /chat/messages`, 응답은 이 요청의 SSE). 내 말풍선은 바로 그리고(clientMessageId), 토큰은 프레임마다 묶어
 * 용이 말 초안(draft)으로 늘려 그린다. 저장된 사건(id 줄)은 대화 캐시에 넣는다 (eventId로 멱등, 스트림과 겹쳐도 한 번).
 * 저장된 말(say)이 오면 초안은 지운다. 실패하면 내 말풍선은 그대로 두고 글을 입력칸에 되돌린다 (conversation.md "보내기").
 * 세션이 거절되면(401) onAuthRequired. 자동으로 다시 보내지 않는다. 화면이 사라지면 진행 중인 요청을 끊는다.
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

  return useCallback(
    async (text: string, photos?: SendPhotos): Promise<boolean> => {
      const photoKey = photos?.ids.join(",") ?? "";
      const clientMessageId = lastNetworkFailure?.text === text && lastNetworkFailure.photoKey === photoKey ? lastNetworkFailure.clientMessageId : newClientMessageId();
      lastNetworkFailure = undefined;
      dispatch({ type: "userSent", clientMessageId, text, atMs: Date.now(), ...(photos !== undefined ? { photos: photos.view } : {}) });
      const batcher = createTokenBatcher((chunk) => dispatch({ type: "draftToken", text: chunk }));
      const onFrame = (frame: SseFrame): void => {
        let json: unknown;
        try {
          json = JSON.parse(frame.data);
        } catch {
          return;
        }
        const parsed = ChatEventSchema.safeParse(json);
        if (!parsed.success) return;
        const event = parsed.data;
        if (event.type === "token") return batcher.push(event.text);
        if (event.type === "done") {
          batcher.flushNow();
          return dispatch({ type: "draftClear" });
        }
        // 저장된 말이 왔으니 토큰 초안은 그 말로 바뀐다 (겹쳐 보이지 않게 먼저 지운다)
        if (event.type === "say") {
          batcher.cancel();
          dispatch({ type: "draftClear" });
        }
        // 저장된 사건은 SSE 프레임의 id가 eventId
        if (frame.id !== undefined) dispatch({ type: "event", eventId: frame.id, event });
      };
      const controller = new AbortController();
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
        await sse({ ...request, signal: controller.signal }, onFrame);
        if (contextErrandId !== undefined && useDraftStore.getState().contextErrandId === contextErrandId) useDraftStore.getState().setContextErrandId(undefined);
        batcher.flushNow();
        dispatch({ type: "draftClear" });
        return true;
      } catch (error) {
        if (controller.signal.aborted) return false; // 화면이 사라짐
        batcher.cancel();
        dispatch({ type: "draftClear" });
        dispatch({ type: "sendFailed", clientMessageId });
        const authFailed = (error instanceof SseHttpError && error.status === 401) || (error instanceof AppError && error.code === "AUTH_REQUIRED");
        if (authFailed) {
          // Q-30: 세션이 거절되면 입력 중 글은 버린다 (글을 입력칸에 되돌리지 않는다)
          api.notifyAuthRequired();
          return false;
        }
        const serverAnswered = error instanceof SseHttpError || error instanceof AppError;
        if (!serverAnswered) lastNetworkFailure = { text, photoKey, clientMessageId };
        const { draft, setDraft } = useDraftStore.getState();
        if (draft === "") setDraft(text);
        // 사진도 글처럼 미리 보기에 되돌린다 (이미 서버에 올라가 있어 다시 올리지 않는다)
        if (photos !== undefined && usePhotoTrayStore.getState().items.length === 0) usePhotoTrayStore.getState().restore(photos.restore);
        return false;
      } finally {
        controllers.current.delete(controller);
      }
    },
    [api, sse, dispatch],
  );
}
