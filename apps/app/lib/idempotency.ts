import { newClientMessageId } from "./ids";

/**
 * 같은 일을 사람이 다시 누르면 같은 `Idempotency-Key`를 쓴다 (CLAUDE.md 9, waiting-and-failure.md "다시 시도").
 * 서버가 첫 결과를 돌려주고 새 실행이 아니다. 일이 끝나면(서버가 답함) 지운다.
 */
const pending = new Map<string, string>();

export function idempotencyKeyFor(operation: string): string {
  let key = pending.get(operation);
  if (key === undefined) {
    key = newClientMessageId();
    pending.set(operation, key);
  }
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
  return pending.has(operation);
}
