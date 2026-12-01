/** 시간 흐름을 시험에서 바꿀 수 있게 하는 자리 (가짜 시계). 시간이 걸린 규칙은 이것으로 읽는다. */
export const CLOCK = "CLOCK";
export interface Clock {
  nowMs(): number;
}
export const systemClock: Clock = { nowMs: () => Date.now() };
