/**
 * 토큰은 오는 대로 그리지 않고 프레임(약 16ms)마다 묶어서 한 번 그린다 (conversation.md "받아 그리기").
 * `schedule`은 시험에서 바꾼다.
 */
export function createTokenBatcher(flush: (text: string) => void, schedule: (run: () => void) => unknown = (run) => setTimeout(run, 16)) {
  let pending = "";
  let scheduled = false;
  const emit = (): void => {
    scheduled = false;
    if (pending === "") return;
    const text = pending;
    pending = "";
    flush(text);
  };
  return {
    push(text: string): void {
      pending += text;
      if (scheduled) return;
      scheduled = true;
      schedule(emit);
    },
    /** 모아 둔 것을 버린다 (저장된 말이 왔으니 토큰 초안은 필요 없다). */
    cancel(): void {
      pending = "";
    },
    /** 남은 것을 바로 내보낸다 (done, 스트림 끝). */
    flushNow(): void {
      emit();
    },
  };
}
