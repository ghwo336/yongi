import type { ExecutionContext } from "@nestjs/common";
import { Inject, Injectable, createParamDecorator } from "@nestjs/common";
import { IDEMPOTENCY_KEY_HEADER } from "@yongi/shared";
import { CLOCK } from "./clock";
import type { Clock } from "./clock";

/** 앱이 만든 키 모양 (UUID 같은 글). 모양이 다르면 없는 것으로 본다 (키 없이 오는 요청은 예전처럼 매번 새로 실행한다). */
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * 요청 머리글 `Idempotency-Key` (api.md: 쓰기 요청은 앱이 만든 UUID를 실을 수 있다). 컨트롤러 인자로 받는다. 없거나 모양이 다르면 undefined.
 * 같은 일을 같은 키로 다시 물으면 서버는 첫 결과를 돌려준다: 앱은 응답을 네트워크 오류로 못 받았을 때만 같은 키로 한 번 다시 묻는다
 * (CLAUDE.md 9의 예외, waiting-and-failure.md "다시 시도").
 */
export const IdempotencyKey = createParamDecorator((_data: unknown, ctx: ExecutionContext): string | undefined => {
  const raw = ctx.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>().headers[IDEMPOTENCY_KEY_HEADER.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value !== undefined && KEY_PATTERN.test(value) ? value : undefined;
});

/** 첫 결과를 기억하는 시간. 앱의 한 번 다시 묻기는 몇 초 안이라 넉넉히 10분이면 된다. */
export const IDEMPOTENCY_TTL_MS = 10 * 60_000;
/** 기억하는 키 수 상한 (넘으면 오래된 것부터 잊는다: 메모리가 끝없이 늘지 않게). */
export const IDEMPOTENCY_MAX_ENTRIES = 5000;

type Entry = { at: number; result: Promise<unknown>; settled: boolean };

/**
 * 같은 사용자의 같은 일(`scope`)을 같은 키로 다시 물으면 다시 실행하지 않고 첫 결과를 돌려준다 (진행 중이면 그 결과를 같이 기다린다).
 * 실패(던짐)는 기억하지 않는다: 사람이 다시 누르면 같은 키로도 다시 실행한다. 키가 없으면 그냥 실행한다.
 * 프로세스 메모리라 재시작하거나 다른 프로세스로 가면 비어 있다: 그때는 서명 요청 쪽 멱등 키(파우치가 같은 키에 같은 요청을 준다)와 읽기 판정의 성질에 기댄다.
 */
@Injectable()
export class IdempotencyStore {
  private readonly entries = new Map<string, Entry>();

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  async once<T>(userId: string, scope: string, key: string | undefined, run: () => Promise<T>): Promise<T> {
    if (key === undefined) return run();
    const id = userId + "|" + scope + "|" + key;
    const now = this.clock.nowMs();
    const found = this.entries.get(id);
    if (found !== undefined && now - found.at < IDEMPOTENCY_TTL_MS) return (await found.result) as T;
    const result = run();
    const entry: Entry = { at: now, result, settled: false };
    const settle = (): void => void (entry.settled = true);
    result.then(settle, settle);
    this.entries.set(id, entry);
    this.trim(now);
    try {
      return await result;
    } catch (error) {
      if (this.entries.get(id)?.result === result) this.entries.delete(id);
      throw error;
    }
  }

  private trim(now: number): void {
    if (this.entries.size <= IDEMPOTENCY_MAX_ENTRIES) return;
    // Map은 넣은 순서대로 돈다: 앞에서부터 기한이 지난 것을, 그래도 넘치면 가장 오래된 것을 지운다. 진행 중인 것은 지우지 않는다 (같은 키가 두 번 실행되지 않게)
    for (const [id, entry] of this.entries) {
      if (this.entries.size <= IDEMPOTENCY_MAX_ENTRIES && now - entry.at < IDEMPOTENCY_TTL_MS) break;
      if (entry.settled) this.entries.delete(id);
    }
  }
}
