import { ApiNetworkError } from "./api";

/**
 * 응답을 네트워크 오류로 못 받았을 때만, 같은 일을 같은 키로 한 번 다시 묻는다 (CLAUDE.md 9의 예외,
 * waiting-and-failure.md "다시 시도"). 서버가 오류로 답했으면 다시 보내지 않는다. 두 번째도 못 받으면 그대로 던진다.
 */
export async function askAgainOnceOnNetworkError<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiNetworkError) return run();
    throw error;
  }
}
