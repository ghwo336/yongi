import type { StoredChatEvent } from "@yongi/shared";

/**
 * 스트림이나 보내기 응답으로 새로 들어온 사건을 듣는 곳 (진동, 심부름 목록 캐시, 지갑 다시 읽기).
 * 기록 이어받기(history)로 들어온 옛 사건은 알리지 않는다.
 */
type Listener = (event: StoredChatEvent) => void;
const listeners = new Set<Listener>();

export function onChatEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function emitChatEvent(event: StoredChatEvent): void {
  for (const listener of [...listeners]) listener(event);
}
