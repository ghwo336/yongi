import { AppError } from "@yongi/shared";
import { useCallback } from "react";
import { announce } from "../../../lib/announce";
import { callInterject } from "../../../copy/CallInterject";
import { fill } from "../../../lib/fill";
import { newClientMessageId } from "../../../lib/ids";
import { useMe } from "../../me/hooks/use-me";
import { useInterject } from "../../errands/hooks/use-errand-actions";
import { useDraftStore } from "../store/draft-store";
import { emptyChatState } from "../store/chat-state";
import type { ChatState } from "../store/chat-state";
import { useChatDispatch, useChatState } from "./use-chat-state";

/** 응답을 네트워크 오류로 못 받은 끼어들기: 같은 글을 사람이 다시 보내면 같은 clientMessageId (서버가 첫 결과를 돌려준다, CLAUDE.md 9의 예외). */
let lastNetworkFailure: { text: string; clientMessageId: string } | undefined;

export function resetInterjectState(): void {
  lastNetworkFailure = undefined;
}

/** 지금 사람과 통화 중인 진행 카드의 통화 (서버가 `LiveCardView.interject`를 줄 때만. 여럿이면 가장 최근). 앱이 통화 상태를 판단하지 않는다. */
export function interjectTarget(state: ChatState): string | undefined {
  for (let i = state.items.length - 1; i >= 0; i -= 1) {
    const item = state.items[i];
    if (item && item.kind !== "user" && item.event.type === "live_card" && item.event.live.interject !== undefined) return item.event.live.interject.callRef;
  }
  return undefined;
}

export function useInterjectTarget(): string | undefined {
  return interjectTarget(useChatState() ?? emptyChatState);
}

/**
 * 통화 중인 용이에게 전하기 (call-interject.md): 내 말풍선은 바로 그리고, 204를 받은 뒤에만 아래에 "전했어요" 줄.
 * 실패하면 말풍선은 남기고 줄 없이 글을 입력칸에 되돌린다 (자동 재시도 없음).
 */
export function useSendInterject() {
  const interject = useInterject();
  const dispatch = useChatDispatch();
  const yongiName = useMe().data?.user.yongiName;
  return useCallback(
    async (callRef: string, text: string): Promise<boolean> => {
      const clientMessageId = lastNetworkFailure?.text === text ? lastNetworkFailure.clientMessageId : newClientMessageId();
      lastNetworkFailure = undefined;
      dispatch({ type: "userSent", clientMessageId, text });
      try {
        await interject(callRef, { text, clientMessageId });
        dispatch({ type: "interjected", clientMessageId });
        // "전했어요" 줄이 생기는 순간 한 번 읽어 준다 (call-interject.md "읽는 순서", 기록을 다시 열 때는 읽지 않는다)
        if (yongiName !== undefined) announce(fill(callInterject.interjectedTemplate, { name: yongiName }));
        return true;
      } catch (error) {
        dispatch({ type: "sendFailed", clientMessageId });
        if (!(error instanceof AppError)) lastNetworkFailure = { text, clientMessageId };
        const { draft, setDraft } = useDraftStore.getState();
        if (draft === "") setDraft(text);
        return false;
      }
    },
    [interject, dispatch, yongiName],
  );
}
