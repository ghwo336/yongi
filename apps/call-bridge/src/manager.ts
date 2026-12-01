import { CallStartBodySchema, type CallEvent, type CallInject } from "@yongi/shared";
import { assertNumberAllowed, maskNumber, maskNumbers, NumberNotAllowedError } from "./allowlist";
import type { Clock } from "./clock";
import type { Logger } from "./log";
import { DISCLOSURE_MARKER } from "./phrases";
import { CallSession, type InjectResult } from "./session";
import type { EventSink } from "./sink";
import type { CallEventDraft, Telephony } from "./telephony/port";

export type StartResult =
  | { ok: true; duplicate: boolean }
  | { ok: false; code: "invalid_body" | "number_not_allowed" | "first_line_missing_disclosure"; message: string };

export type ManagerDeps = {
  telephony: Telephony;
  sink: EventSink;
  clock: Clock;
  /** 거는 번호(to)의 번호 목록 */
  allowedCallNumbers: readonly string[];
  /** 넘기기 번호(handoffTo)의 번호 목록 */
  allowedHandoffNumbers: readonly string[];
  log: Logger;
};

/**
 * POST /calls와 inject, hangup, handoff를 받아 통화(CallSession)를 돌린다.
 * 같은 callRef는 한 번만 건다: 다시 와도 새 전화를 걸지 않는다 (멱등, 자동 재발신 없음, CLAUDE.md 9).
 * 번호 목록 확인은 포트에 dial을 맡기기 전에 한다 (verify 규칙 C12).
 */
export class CallManager {
  private readonly sessions = new Map<string, CallSession>();
  /** callRef별 사건 전달 줄: 순서를 지킨다. */
  private readonly queues = new Map<string, Promise<void>>();

  constructor(private readonly deps: ManagerDeps) {}

  async start(rawBody: unknown): Promise<StartResult> {
    const parsed = CallStartBodySchema.safeParse(rawBody);
    if (!parsed.success) return { ok: false, code: "invalid_body", message: "본문이 CallStartBody가 아니다" };
    const { to, plan } = parsed.data;
    if (this.sessions.has(plan.callRef)) return { ok: true, duplicate: true };

    try {
      assertNumberAllowed(to, this.deps.allowedCallNumbers);
      if (plan.handoffTo !== undefined) assertNumberAllowed(plan.handoffTo, this.deps.allowedHandoffNumbers);
    } catch (e) {
      if (e instanceof NumberNotAllowedError) return { ok: false, code: "number_not_allowed", message: e.message };
      throw e;
    }
    if (!plan.firstLine.includes(DISCLOSURE_MARKER)) {
      return { ok: false, code: "first_line_missing_disclosure", message: "firstLine에 AI 비서라는 고지가 없다" };
    }

    const session = new CallSession(plan, this.deps.clock, (e) => this.deliver(e), this.deps.log, this.deps.allowedHandoffNumbers);
    this.sessions.set(plan.callRef, session);
    this.deps.log.info("통화 시작 " + plan.callRef + " -> " + maskNumber(to) + " (" + this.deps.telephony.kind + ")");
    try {
      const leg = await this.deps.telephony.dial({ to, plan }, (d: CallEventDraft) => session.onDraft(d), session.gate);
      session.attach(leg);
    } catch (e) {
      // 전화망 오류: 다시 걸지 않는다. 오류로 끝났다고 알린다.
      this.deps.log.error("dial 실패 " + plan.callRef + ": " + (e instanceof Error ? e.name + " " + maskNumbers(e.message) : "알 수 없음"));
      session.fail();
    }
    return { ok: true, duplicate: false };
  }

  inject(callRef: string, body: CallInject): "ok" | "unknown_call" | InjectResult {
    const s = this.sessions.get(callRef);
    return s ? s.inject(body) : "unknown_call";
  }

  hangup(callRef: string): "ok" | "unknown_call" {
    const s = this.sessions.get(callRef);
    if (!s) return "unknown_call";
    s.hangup();
    return "ok";
  }

  requestHandoff(callRef: string): "ok" | "unknown_call" | "not_possible" {
    const s = this.sessions.get(callRef);
    if (!s) return "unknown_call";
    return s.requestHandoff() ? "ok" : "not_possible";
  }

  /** 브리지가 내려간다: 진행 중인 통화를 오류로 끝내고 shareable을 지운다 (사용자가 끊은 것이 아니다). */
  shutdown(): void {
    for (const s of this.sessions.values()) s.abort();
  }

  /** 끝난 통화 기록 정리 대신 callRef 재사용 방지를 위해 보관한다 (메모리 상한은 3단계에서 정한다). */
  private deliver(event: CallEvent): void {
    const prev = this.queues.get(event.callRef) ?? Promise.resolve();
    const next = prev.then(() => this.deps.sink.send([event])).catch(() => this.deps.log.error("사건 전달 실패"));
    this.queues.set(event.callRef, next);
  }

  /** 시험용: 지금까지 쌓인 전달을 기다린다. */
  async flush(): Promise<void> {
    await Promise.all([...this.queues.values()]);
  }
}
