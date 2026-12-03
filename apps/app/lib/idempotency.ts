import { newClientMessageId } from "./ids";

/**
 * 같은 일을 사람이 다시 누르면 같은 `Idempotency-Key`를 쓴다 (CLAUDE.md 9, waiting-and-failure.md "다시 시도").
 * 서버가 첫 결과를 돌려주고 새 실행이 아니다. 일이 끝나면(서버가 답함) 지운다.
 */
const pending = new Map<string, { key: string; at: number }>();

/**
 * 응답을 못 받아 남긴 키가 살아 있는 시간. 서버가 첫 결과를 기억하는 시간(10분, IDEMPOTENCY_TTL_MS)보다 1분 짧다: 경계에서 앱이 쥔 키를 서버가 이미 잊은 채 보내는 일이 없게:
 * 서버가 잊은 뒤에도 옛 키로 가면 서버나 파우치가 옛 요청을 돌려줄 수 있어서, 이 시간이 지나면 새 키로 보낸다.
 */
export const IDEMPOTENCY_KEY_TTL_MS = 9 * 60_000;

function live(operation: string): { key: string; at: number } | undefined {
  const found = pending.get(operation);
  if (found !== undefined && Date.now() - found.at >= IDEMPOTENCY_KEY_TTL_MS) {
    pending.delete(operation);
    return undefined;
  }
  return found;
}

export function idempotencyKeyFor(operation: string): string {
  const found = live(operation);
  if (found !== undefined) return found.key;
  const key = newClientMessageId();
  pending.set(operation, { key, at: Date.now() });
  return key;
}

export function forgetIdempotencyKey(operation: string): void {
  pending.delete(operation);
}

export function resetIdempotencyKeys(): void {
  pending.clear();
}

/** 응답을 못 받아 아직 끝나지 않은 같은 일인가 (다시 누르면 같은 키로 간다. 그 사이 보낼 내용을 바꾸지 못하게 쓴다). */
export function hasPendingIdempotencyKey(operation: string): boolean {
  return live(operation) !== undefined;
}
