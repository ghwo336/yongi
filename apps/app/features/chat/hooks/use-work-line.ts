import type { ActivityKind } from "@yongi/shared";
import { useEffect, useRef, useState } from "react";
import type { ChatState } from "../store/chat-state";

/** DR-90 DECISIONS 3, 5절: 그 일이 이만큼 이어져야 한 줄을 띄운다, 한 번 띄운 줄은 바뀌어도 이만큼 둔다 (깜빡임 막기), 새 글도 새 일도 이만큼 없으면 둘째 줄 */
export const WORK_LINE_DELAY_MS = 600;
export const WORK_LINE_HOLD_MS = 800;
export const WORK_LINE_SLOW_MS = 8000;

export type WorkLineView = { kind: ActivityKind; slow: boolean; /** 쓰던 글 아래라서 끝에 작은 점 */ dots: boolean };

/**
 * 답을 쓰는 중인 말의 "지금 하는 일 한 줄" (ChatWaitActivity, ChatWaitSlow, ChatStreaming 보드).
 * 하는 일 = 서버가 알린 activity, 없으면 글이 오기 전에는 thinking (서버가 첫 thinking을 보내지 않으니 앱이 스스로 둔다), 글이 오는 중이면 없다.
 * 0.6초 넘게 이어지면 띄우고, 바뀌어도 한 줄을 0.8초는 둔다, 새 글도 새 일도 8초 없으면 둘째 줄 (state.reply.seq가 바뀌면 다시 센다).
 * 글이 오면 한 줄은 바로 지운다 (점이 글 말풍선이 되는 순간).
 */
export function useWorkLine(reply: ChatState["reply"], hasDraft: boolean): WorkLineView | undefined {
  const replyId = reply?.clientMessageId;
  const target: ActivityKind | undefined = reply === undefined ? undefined : (reply.activity ?? (hasDraft ? undefined : "thinking"));
  const [shown, setShown] = useState<ActivityKind | undefined>(undefined);
  const shownAt = useRef(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (target === undefined) {
      setShown(undefined);
      return;
    }
    if (shown === target) return;
    const wait = shown === undefined ? WORK_LINE_DELAY_MS : Math.max(0, shownAt.current + WORK_LINE_HOLD_MS - Date.now());
    const timer = setTimeout(() => {
      shownAt.current = Date.now();
      setShown(target);
    }, wait);
    return () => clearTimeout(timer);
  }, [target, shown, replyId]);

  const seq = reply?.seq;
  useEffect(() => {
    setSlow(false);
    if (replyId === undefined) return;
    const timer = setTimeout(() => setSlow(true), WORK_LINE_SLOW_MS);
    return () => clearTimeout(timer);
  }, [replyId, seq]);

  if (reply === undefined) return undefined;
  // 오래 걸리는데 보일 한 줄이 없으면(글을 쓰다 멈춤) 기본 일로 둘째 줄을 붙인다
  if (shown === undefined && !slow) return undefined;
  return { kind: shown ?? "thinking", slow, dots: hasDraft };
}
