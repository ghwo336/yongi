/** 조건이 참이 될 때까지 기다린다 (비동기 작업 시험용). */
export async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 10_000, stepMs = 50): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error("시간 안에 조건이 맞지 않았다");
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
