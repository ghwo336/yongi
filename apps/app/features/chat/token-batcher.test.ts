import { createTokenBatcher } from "./token-batcher";

describe("토큰 묶기", () => {
  it("한 프레임에 온 토큰은 한 번에 내보낸다", () => {
    const flush = jest.fn();
    const frames: (() => void)[] = [];
    const batcher = createTokenBatcher(flush, (run) => frames.push(run));
    batcher.push("안");
    batcher.push("녕");
    expect(flush).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);
    frames[0]?.();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledWith("안녕");
  });

  it("다음 프레임의 토큰은 다시 예약한다", () => {
    const flush = jest.fn();
    const frames: (() => void)[] = [];
    const batcher = createTokenBatcher(flush, (run) => frames.push(run));
    batcher.push("a");
    frames.shift()?.();
    batcher.push("b");
    frames.shift()?.();
    expect(flush.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("flushNow는 남은 것을 바로 내보내고, 예약된 프레임은 빈손이다", () => {
    const flush = jest.fn();
    const frames: (() => void)[] = [];
    const batcher = createTokenBatcher(flush, (run) => frames.push(run));
    batcher.push("끝");
    batcher.flushNow();
    frames[0]?.();
    expect(flush.mock.calls).toEqual([["끝"]]);
  });

  it("cancel은 모아 둔 것을 버린다", () => {
    const flush = jest.fn();
    const frames: (() => void)[] = [];
    const batcher = createTokenBatcher(flush, (run) => frames.push(run));
    batcher.push("버릴 것");
    batcher.cancel();
    frames[0]?.();
    batcher.flushNow();
    expect(flush).not.toHaveBeenCalled();
  });
});
