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
