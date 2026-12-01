import { API_ROUTES, ChatEventSchema } from "@yongi/shared";
import { useCallback } from "react";
import { newClientMessageId } from "../../../lib/ids";
import { useServices } from "../../../lib/services";
import type { SseFrame } from "../../../lib/sse";
import { useDraftStore } from "../store/draft-store";
import { createTokenBatcher } from "../token-batcher";
import { useChatDispatch } from "./use-chat-state";

/**
 * 말 보내기 (`POST /chat/messages`, 응답은 이 요청의 SSE). 내 말풍선은 바로 그리고(clientMessageId), 토큰은 프레임마다 묶어
 * 용이 말 초안(draft)으로 늘려 그린다. 저장된 사건(id 줄)은 대화 캐시에 넣는다 (eventId로 멱등, 스트림과 겹쳐도 한 번).
 * 실패하면 내 말풍선은 그대로 두고 글을 입력칸에 되돌린다 (conversation.md "보내기"). 자동으로 다시 보내지 않는다.
 */
export function useSendMessage() {
  const { api, sse } = useServices();
  const dispatch = useChatDispatch();

  return useCallback(
    async (text: string): Promise<boolean> => {
      const clientMessageId = newClientMessageId();
      dispatch({ type: "userSent", clientMessageId, text });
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
        // 저장된 사건은 SSE 프레임의 id가 eventId
        if (frame.id !== undefined) dispatch({ type: "event", eventId: frame.id, event });
      };
      try {
        const request = api.streamRequest(API_ROUTES.chatMessages, { body: { text, clientMessageId }, idempotencyKey: clientMessageId });
        await sse({ ...request, signal: new AbortController().signal }, onFrame);
        batcher.flushNow();
        dispatch({ type: "draftClear" });
        return true;
      } catch {
        batcher.flushNow();
        dispatch({ type: "draftClear" });
        dispatch({ type: "sendFailed", clientMessageId });
        const { draft, setDraft } = useDraftStore.getState();
        if (draft === "") setDraft(text);
        return false;
      }
    },
    [api, sse, dispatch],
  );
}
