import { forgetIdempotencyKey, idempotencyKeyFor } from "./idempotency";
import { askAgainOnceOnNetworkError } from "./retry";

/**
 * 사람이 한 번 누른 일을 같은 `Idempotency-Key`로 보낸다 (CLAUDE.md 9의 예외, waiting-and-failure.md "다시 시도").
 * 응답을 네트워크 오류로 못 받았을 때만 같은 키로 한 번 다시 묻는다 (서버가 첫 결과를 돌려주고 새 실행이 아니다). 서버가 오류로 답했으면 다시 보내지 않고 키를 지운다.
 * 두 번 다 못 받으면 키를 남긴다: 사람이 같은 일을 다시 누르면 같은 키로 간다. `operation`은 일의 이름과 내용 (내용이 다르면 다른 일이다).
 * 이 밖의 자동 재시도는 없다.
 */
export async function runKeyed<T>(operation: string, run: (key: string) => Promise<T>): Promise<T> {
  const key = idempotencyKeyFor(operation);
  try {
    const result = await askAgainOnceOnNetworkError(() => run(key));
    forgetIdempotencyKey(operation);
    return result;
  } catch (error) {
    if (!(error instanceof Error && error.name === "ApiNetworkError")) forgetIdempotencyKey(operation);
    throw error;
  }
}
