import { CallEventSchema, type CallEvent, type CallInject, type CallPlan } from "@yongi/shared";
import { assertNumberAllowed, NumberNotAllowedError } from "./allowlist";
import type { Clock } from "./clock";
import type { Logger } from "./log";
import { ASK_USER_TIMEOUT_SEC, PHRASE_ASK_TIMEOUT } from "./phrases";
import type { CallEventDraft, CallGate, CallLeg } from "./telephony/port";

type EndReason = Extract<CallEvent, { type: "ended" }>["reason"];
export type InjectResult = "ok" | "no_such_question" | "not_ready" | "share_not_allowed";

/** 첫마디 고지 전에 나가면 안 되는 것은 용이 자신의 말뿐이다 (CLAUDE.md 12). 받는 쪽 말(자동응답, "여보세요")과 번호 누르기는 고지 전에도 올라온다. */
function isYongiSpeech(d: CallEventDraft): boolean {
  return (d.type === "line" && d.side === "yongi") || d.type === "ask_user" || d.type === "handoff_requested";
}
/** 첫마디를 하는 때: 사람이나 상담원이 받은 상태 (가게는 in_call, 고객센터는 with_agent). */
const DISCLOSE_AT = new Set(["in_call", "with_agent"]);
const ANSWERED = new Set(["in_call", "ivr", "on_hold", "with_agent", "handoff"]);

/**
 * 통화 한 건의 상태. 포트가 올린 사건에 callRef, seq(1부터), atMs를 붙여 내보내고, 규칙을 강제한다:
 * 첫마디는 plan.firstLine 그대로, 상한(통화 길이, 누적 대기, 번호 누르기, 받기 전 기다림)은 코드로, 끝나면 shareable을 지운다. 재발신 없음.
 * 포트는 CallGate로 번호 누르기와 용이 말을 먼저 허락받는다 (telephony/port.ts).
 */
export class CallSession {
  private seq = 0;
  private leg: CallLeg | undefined;
  private pendingSpeech: string[] = [];
  private disclosed = false;
  private wrappedUp = false;
  private ended = false;
  private readonly startedAtMs: number;
  private answeredAtMs: number | undefined;
  private onHold = false;
  private holdMs = 0; // 지난 대기 구간의 합 (누적)
  private holdSegmentStartMs = 0;
  private activeMs = 0; // 대기를 뺀 통화 시간
  private lastMarkMs = 0;
  private digitPresses = 0;
  private digitCredits = 0;
  private pendingAsk: { questionId: string; shareKey?: string; cancel: () => void } | undefined;
  private cancelTick: (() => void) | undefined;
  /** 이번 통화 동안만 메모리에 둔다. 끝나면 지운다 (call-agent.md "끝난 뒤"). */
  private shareable: Record<string, string>;

  constructor(
    readonly plan: CallPlan,
    private readonly clock: Clock,
    private readonly out: (event: CallEvent) => void,
    private readonly log: Logger,
    private readonly allowedHandoffNumbers: readonly string[] = [],
  ) {
    this.shareable = { ...plan.shareable };
    this.startedAtMs = clock.now();
    this.lastMarkMs = this.startedAtMs;
    this.cancelTick = clock.setInterval(() => this.guard(() => this.tick()), 1000);
  }

  get isEnded(): boolean {
    return this.ended;
  }

  /** 이 통화에서 말해도 되는 정보. 끝나면 비어 있다. */
  get shareableNow(): Readonly<Record<string, string>> {
    return this.shareable;
  }

  /** 포트에 주는 문 (telephony/port.ts CallGate). */
  readonly gate: CallGate = {
    approveDigits: () => {
      if (this.ended) return false;
      if (this.digitPresses >= this.plan.limits.maxDigits) {
        this.log.warn("번호 누르기 상한, 누르지 않고 끊는다");
        this.end("ivr_stuck");
        return false;
      }
      this.digitPresses += 1;
      this.digitCredits += 1;
      return true;
    },
    speechReleased: () => this.disclosed && !this.ended,
  };

  attach(leg: CallLeg): void {
    this.leg = leg;
    for (const t of this.pendingSpeech) leg.speak(t);
    this.pendingSpeech = [];
    if (this.ended) leg.hangup();
  }

  /** 포트가 올린 사건. 던지지 않는다: 문제가 생기면 오류로 끝낸다. */
  onDraft(draft: CallEventDraft): void {
    this.guard(() => this.handleDraft(draft));
  }

  private handleDraft(draft: CallEventDraft): void {
    if (this.ended) return;
    this.accrue();
    if (draft.type === "ended") {
      this.finish(draft.reason);
      return;
    }
    if (isYongiSpeech(draft) && !this.disclosed) {
      this.violation("첫마디 고지 전에 용이가 말하는 사건 (" + draft.type + ")");
      return;
    }
    switch (draft.type) {
      case "status":
        this.onStatus(draft.status);
        return;
      case "dtmf":
        if (this.digitCredits <= 0) {
          this.violation("승인 없이 번호를 누르는 사건 (CallGate.approveDigits 계약)");
          return;
        }
        this.digitCredits -= 1;
        this.emit(draft);
        return;
      case "handoff_requested":
        if (this.plan.mode !== "support" || this.plan.handoffTo === undefined) {
          this.log.warn("넘기기 요청을 받을 수 없는 통화라 버린다");
          return;
        }
        this.emit(draft);
        return;
      case "ask_user":
        this.startAsk(draft.questionId, draft.shareKey);
        this.emit(draft);
        return;
      default:
        this.emit(draft);
    }
  }

  private onStatus(status: Extract<CallEventDraft, { type: "status" }>["status"]): void {
    const now = this.clock.now();
    if (ANSWERED.has(status) && this.answeredAtMs === undefined) {
      this.answeredAtMs = now;
      this.lastMarkMs = now;
    }
    if (status === "on_hold" && !this.onHold) {
      this.onHold = true;
      this.holdSegmentStartMs = now;
    } else if (status !== "on_hold" && this.onHold) {
      this.holdMs += now - this.holdSegmentStartMs;
      this.onHold = false;
    }
    if (status === "wrapping_up") this.wrappedUp = true;
    this.emit({ type: "status", status });
    if (DISCLOSE_AT.has(status) && !this.disclosed) {
      // 첫마디는 서버 템플릿(plan.firstLine) 그대로. 모델이나 포트가 만들지 않는다.
      this.disclosed = true;
      this.emit({ type: "line", side: "yongi", text: this.plan.firstLine });
      this.speak(this.plan.firstLine);
    }
  }

  /** `inject`: 사용자 끼어들기, ask_user 답. */
  inject(body: CallInject): InjectResult {
    if (this.ended) return "ok";
    if (body.kind === "interject") {
      if (!this.disclosed) return "not_ready"; // 첫마디 고지 전에는 사용자 말을 통화에 넣지 않는다
      this.leg?.interject(body.text);
      return "ok";
    }
    if (this.pendingAsk?.questionId !== body.questionId) return "no_such_question";
    // 허락은 물은 정보 하나만 더한다: 다른 키가 섞이면 통째로 거절 (call-agent.md, api.md "answer")
    const keys = Object.keys(body.share ?? {});
    if (body.allow && keys.some((k) => k !== this.pendingAsk?.shareKey)) return "share_not_allowed";
    this.pendingAsk.cancel();
    this.pendingAsk = undefined;
    if (body.allow && body.share) this.shareable = { ...this.shareable, ...body.share };
    this.leg?.answerAsk(body.questionId, body.allow);
    return "ok";
  }

  /** 사용자가 끊었다. */
  hangup(): void {
    this.guard(() => this.end("user_hangup"));
  }

  /** 브리지가 내려간다. 사용자가 끊은 것이 아니라 오류로 끝낸다. */
  abort(): void {
    this.guard(() => this.end("error"));
  }

  /** 사용자 폰으로 넘기기. 넘길 수 없는 통화면 false. */
  requestHandoff(): boolean {
    const handoffTo = this.plan.handoffTo;
    if (this.ended || this.plan.mode !== "support" || handoffTo === undefined || this.leg === undefined) return false;
    try {
      // 두 번째 다리도 번호 목록 확인을 거친다 (manager가 계획을 받을 때 한 번 봤어도 여기서 다시: CLAUDE.md 12, C12)
      assertNumberAllowed(handoffTo, this.allowedHandoffNumbers);
    } catch (e) {
      if (e instanceof NumberNotAllowedError) return false;
      throw e;
    }
    this.leg.handoff(handoffTo);
    return true;
  }

  /** 포트 오류 (dial 실패 등). 다시 걸지 않는다. */
  fail(): void {
    this.guard(() => this.end("error"));
  }

  private startAsk(questionId: string, shareKey: string | undefined): void {
    this.pendingAsk?.cancel();
    const cancel = this.clock.setTimeout(
      () =>
        this.guard(() => {
          this.pendingAsk = undefined;
          if (this.ended) return;
          this.emit({ type: "line", side: "yongi", text: PHRASE_ASK_TIMEOUT });
          this.speak(PHRASE_ASK_TIMEOUT);
          this.end("no_progress");
        }),
      ASK_USER_TIMEOUT_SEC * 1000,
    );
    this.pendingAsk = { questionId, ...(shareKey === undefined ? {} : { shareKey }), cancel };
  }

  private speak(text: string): void {
    if (this.leg) this.leg.speak(text);
    else this.pendingSpeech.push(text);
  }

  private accrue(): void {
    const now = this.clock.now();
    if (this.answeredAtMs !== undefined && !this.onHold) this.activeMs += now - this.lastMarkMs;
    this.lastMarkMs = now;
  }

  /**
   * 1초마다: 받기 전 기다림, 통화 길이(대기 제외), 누적 대기 상한을 코드로 강제한다. 모델이나 포트가 넘겨도 끊는다.
   * 받기 전(dialing, ringing)에 얼마나 기다릴지는 위키에 값이 없어 plan.limits.maxDurationSec을 천장으로 쓴다 (확인 필요: 호재).
   */
  private tick(): void {
    if (this.ended) return;
    this.accrue();
    const now = this.clock.now();
    if (this.answeredAtMs === undefined) {
      if (now - this.startedAtMs >= this.plan.limits.maxDurationSec * 1000) this.end("no_answer");
      return;
    }
    const holdTotal = this.holdMs + (this.onHold ? now - this.holdSegmentStartMs : 0);
    if (this.onHold && holdTotal >= this.plan.limits.maxHoldSec * 1000) {
      this.end("hold_timeout");
    } else if (this.activeMs >= this.plan.limits.maxDurationSec * 1000) {
      this.end("max_duration");
    }
  }

  private violation(message: string): void {
    this.log.error("규칙 위반으로 끊는다: " + message);
    this.end("error");
  }

  /** 우리가 끊는다: 포트에 끊으라 하고 끝 사건을 낸다. */
  private end(reason: EndReason): void {
    if (this.ended) return;
    this.accrue();
    this.leg?.hangup();
    this.finish(reason);
  }

  private finish(reason: EndReason): void {
    if (this.ended) return;
    if (this.answeredAtMs !== undefined && !this.wrappedUp && reason !== "handed_off") this.emit({ type: "status", status: "wrapping_up" });
    const durationSec = this.answeredAtMs === undefined ? 0 : Math.floor((this.clock.now() - this.answeredAtMs) / 1000);
    this.emit({ type: "ended", reason, durationSec });
    this.ended = true;
    this.pendingAsk?.cancel();
    this.pendingAsk = undefined;
    this.cancelTick?.();
    this.shareable = {};
  }

  /** 타이머, 소켓 처리기에서 부르는 일은 던지지 않는다. 문제가 생기면 기록하고 오류로 끝낸다. */
  private guard(fn: () => void): void {
    try {
      fn();
    } catch (e) {
      this.log.error("통화 처리 중 오류, 오류로 끝낸다: " + (e instanceof Error ? e.name : "알 수 없음"));
      try {
        this.end("error");
      } catch {
        this.ended = true;
        this.cancelTick?.();
        this.shareable = {};
      }
    }
  }

  private emit(draft: CallEventDraft): void {
    if (this.ended) return;
    // 모양을 먼저 확인하고 통과해야 seq를 올린다 (건너뛴 번호가 생기지 않게)
    const parsed = CallEventSchema.safeParse({ ...draft, callRef: this.plan.callRef, seq: this.seq + 1, atMs: this.clock.now() });
    if (!parsed.success) {
      this.log.error("모양이 틀린 사건 (" + draft.type + "), 오류로 끝낸다");
      if (draft.type !== "ended") this.end("error");
      return;
    }
    this.seq += 1;
    this.out(parsed.data);
  }
}
