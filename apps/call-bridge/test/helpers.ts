import type { CallEvent, CallPlan } from "@yongi/shared";
import type { Clock } from "../src/clock";
import type { EventSink } from "../src/sink";

/** 손으로 돌리는 시계. */
export class FakeClock implements Clock {
  private t: number;
  private seq = 0;
  private timers = new Map<number, { at: number; fn: () => void; every?: number }>();
  constructor(start = 1_800_000_000_000) {
    this.t = start;
  }
  now(): number {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number): () => void {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + ms, fn });
    return () => void this.timers.delete(id);
  }
  setInterval(fn: () => void, ms: number): () => void {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + ms, fn, every: ms });
    return () => void this.timers.delete(id);
  }
  /** ms만큼 흘리며 때가 된 타이머를 순서대로 부른다. */
  advance(ms: number): void {
    const target = this.t + ms;
    for (;;) {
      let nextId: number | undefined;
      let nextAt = Infinity;
      for (const [id, tm] of this.timers) {
        if (tm.at <= target && tm.at < nextAt) {
          nextAt = tm.at;
          nextId = id;
        }
      }
      if (nextId === undefined) break;
      const tm = this.timers.get(nextId);
      if (!tm) break;
      this.t = tm.at;
      if (tm.every) tm.at += tm.every;
      else this.timers.delete(nextId);
      tm.fn();
    }
    this.t = target;
  }
}

export class MemorySink implements EventSink {
  events: CallEvent[] = [];
  send(events: CallEvent[]): Promise<void> {
    this.events.push(...events);
    return Promise.resolve();
  }
  types(): string[] {
    return this.events.map((e) => (e.type === "status" ? "status:" + e.status : e.type === "ended" ? "ended:" + e.reason : e.type));
  }
}

export const SHOP_NUMBER = "+821012345678";
export const USER_NUMBER = "+821099998888";
/** 시험용 첫마디 (shared.md 템플릿 모양). 위키 대본이 아니다. */
export const FIRST_LINE = "안녕하세요, 시험 님 대신 전화드린 AI 비서 시험이예요. 시험 용건";

export function makePlan(over: Partial<CallPlan> = {}): CallPlan {
  return {
    callRef: "call-1",
    purpose: "시험 용건",
    questions: [{ id: "q1", text: "시험 질문" }],
    shareable: { 이름: "시험" },
    userDisplayName: "시험",
    yongiName: "시험",
    firstLine: FIRST_LINE,
    limits: { maxDurationSec: 180, maxHoldSec: 2400, maxDigits: 3 },
    mode: "shop",
    ...over,
  };
}
