import { describe, expect, it, vi } from "vitest";
import { IDEMPOTENCY_MAX_ENTRIES, IDEMPOTENCY_TTL_MS, IdempotencyStore } from "./idempotency";

const make = () => {
  const clock = { ms: 1_000_000, nowMs(): number { return this.ms; } };
  return { clock, store: new IdempotencyStore(clock) };
};

describe("IdempotencyStore: 같은 키로 다시 물으면 첫 결과", () => {
  it("키가 없으면 그냥 매번 실행한다", async () => {
    const { store } = make();
    const run = vi.fn(async () => Math.random());
    const a = await store.once("u", "s", undefined, run);
    const b = await store.once("u", "s", undefined, run);
    expect(run).toHaveBeenCalledTimes(2);
    expect(a).not.toBe(b);
  });

  it("같은 (사용자, 일, 키)는 한 번만 실행하고 첫 결과를 돌려준다. 사용자, 일, 키가 다르면 따로 실행한다", async () => {
    const { store } = make();
    let n = 0;
    const run = vi.fn(async () => ++n);
    expect(await store.once("u", "s", "key-0001", run)).toBe(1);
    expect(await store.once("u", "s", "key-0001", run)).toBe(1);
    expect(await store.once("u2", "s", "key-0001", run)).toBe(2);
    expect(await store.once("u", "s2", "key-0001", run)).toBe(3);
    expect(await store.once("u", "s", "key-0002", run)).toBe(4);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("진행 중인 같은 키는 그 결과를 같이 기다린다 (두 번 실행하지 않는다)", async () => {
    const { store } = make();
    let release: (v: number) => void = () => undefined;
    const run = vi.fn(() => new Promise<number>((resolve) => (release = resolve)));
    const first = store.once("u", "s", "key-0001", run);
    const second = store.once("u", "s", "key-0001", run);
    release(7);
    expect(await Promise.all([first, second])).toEqual([7, 7]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("실패는 기억하지 않는다: 같은 키로 사람이 다시 누르면 다시 실행한다", async () => {
    const { store } = make();
    let fail = true;
    const run = vi.fn(async () => {
      if (fail) throw new Error("서버가 거절");
      return "ok";
    });
    await expect(store.once("u", "s", "key-0001", run)).rejects.toThrow("서버가 거절");
    fail = false;
    expect(await store.once("u", "s", "key-0001", run)).toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("기한(10분)이 지나면 잊는다", async () => {
    const { store, clock } = make();
    let n = 0;
    const run = async () => ++n;
    expect(await store.once("u", "s", "key-0001", run)).toBe(1);
    clock.ms += IDEMPOTENCY_TTL_MS - 1;
    expect(await store.once("u", "s", "key-0001", run)).toBe(1);
    clock.ms += 1;
    expect(await store.once("u", "s", "key-0001", run)).toBe(2);
  });

  it("기억하는 수에 상한이 있다 (넘치면 오래된 것부터 잊는다)", async () => {
    const { store } = make();
    let n = 0;
    const run = async () => ++n;
    for (let i = 0; i < IDEMPOTENCY_MAX_ENTRIES + 10; i++) await store.once("u", "s", "key-" + String(i).padStart(6, "0"), run);
    const before = n;
    await store.once("u", "s", "key-" + String(IDEMPOTENCY_MAX_ENTRIES + 9).padStart(6, "0"), run); // 가장 새 것은 남아 있다
    expect(n).toBe(before);
    await store.once("u", "s", "key-000000", run); // 가장 오래된 것은 잊었다
    expect(n).toBe(before + 1);
  });

  it("넘칠 때도 진행 중인 키는 지우지 않는다 (같은 키로 오면 그 결과를 기다린다)", async () => {
    const { store } = make();
    let release: (v: string) => void = () => undefined;
    const slow = vi.fn(() => new Promise<string>((resolve) => (release = resolve)));
    const inflight = store.once("u", "s", "key-slow-1", slow);
    for (let i = 0; i < IDEMPOTENCY_MAX_ENTRIES + 5; i++) await store.once("u", "s", "key-" + String(i).padStart(6, "0"), async () => i);
    const again = store.once("u", "s", "key-slow-1", slow);
    release("끝");
    expect(await Promise.all([inflight, again])).toEqual(["끝", "끝"]);
    expect(slow).toHaveBeenCalledTimes(1);
  });
});
