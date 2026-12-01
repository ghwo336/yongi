import { CallEventSchema, type CallEvent, type CallInject, type CallPlan } from "@yongi/shared";
import type { Clock } from "./clock";
import type { Logger } from "./log";
import { ASK_USER_TIMEOUT_SEC, PHRASE_ASK_TIMEOUT } from "./phrases";
import type { CallEventDraft, CallLeg } from "./telephony/port";

type EndReason = Extract<CallEvent, { type: "ended" }>["reason"];

/** 말하는 사건은 첫마디 고지가 나간 뒤에만 나간다 (CLAUDE.md 12). 번호 누르기(dtmf)는 소리 신호라 자동응답 앞에서 먼저 나갈 수 있다. */
const SPEECH_TYPES = new Set<CallEventDraft["type"]>(["line", "answer", "ask_user", "handoff_requested"]);
/** 첫마디를 하는 때: 사람이나 상담원이 받은 상태 (가게는 in_call, 고객센터는 with_agent). */
const DISCLOSE_AT = new Set(["in_call", "with_agent"]);
const ANSWERED = new Set(["in_call", "ivr", "on_hold", "with_agent", "handoff"]);

/**
 * 통화 한 건의 상태. 포트가 올린 사건에 callRef, seq(1부터), atMs를 붙여 내보내고, 규칙을 강제한다:
 * 첫마디는 plan.firstLine 그대로, 상한(통화 길이, 대기, 번호 누르기)은 코드로, 끝나면 shareable을 지운다. 재발신 없음.
 */
export class CallSession {
  private seq = 0;
  private leg: CallLeg | undefined;
  private pendingSpeech: string[] = [];
  private disclosed = false;
  private wrappedUp = false;
  private ended = false;
  private answeredAtMs: number | undefined;
  private onHold = false;
  private holdStartMs = 0;
  private activeMs = 0;
  private lastMarkMs = 0;
  private digitPresses = 0;
  private pendingAsk: { questionId: string; cancel: () => void } | undefined;
  private cancelTick: (() => void) | undefined;
  /** 이번 통화 동안만 메모리에 둔다. 끝나면 지운다 (call-agent.md "끝난 뒤"). */
  private shareable: Record<string, string>;

  constructor(
    readonly plan: CallPlan,
    private readonly clock: Clock,
    private readonly out: (event: CallEvent) => void,
    private readonly log: Logger,
  ) {
    this.shareable = { ...plan.shareable };
    this.lastMarkMs = clock.now();
    this.cancelTick = clock.setInterval(() => this.tick(), 1000);
  }

  get isEnded(): boolean {
    return this.ended;
  }

  /** 이 통화에서 말해도 되는 정보 (시험과 포트가 읽는다). 끝나면 비어 있다. */
  get shareableNow(): Readonly<Record<string, string>> {
    return this.shareable;
  }

  attach(leg: CallLeg): void {
    this.leg = leg;
    for (const t of this.pendingSpeech) leg.speak(t);
    this.pendingSpeech = [];
    if (this.ended) leg.hangup();
  }

  /** 포트가 올린 사건. */
  onDraft(draft: CallEventDraft): void {
    if (this.ended) return;
    this.accrue();
    if (draft.type === "ended") {
      this.finish(draft.reason);
      return;
    }
    if (SPEECH_TYPES.has(draft.type) && !this.disclosed) {
      this.violation("첫마디 고지 전에 말하는 사건 (" + draft.type + ")");
      return;
    }
    switch (draft.type) {
      case "status":
        this.onStatus(draft.status);
        return;
      case "dtmf":
        this.digitPresses += 1;
        if (this.digitPresses > this.plan.limits.maxDigits) {
          this.log.warn("번호 누르기 상한 초과, 끊는다");
          this.end("ivr_stuck");
          return;
        }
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
        this.startAsk(draft.questionId);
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
      this.holdStartMs = now;
    } else if (status !== "on_hold" && this.onHold) {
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
  inject(body: CallInject): "ok" | "no_such_question" {
    if (this.ended) return "ok";
    if (body.kind === "interject") {
      this.leg?.interject(body.text);
      return "ok";
    }
    if (this.pendingAsk?.questionId !== body.questionId) return "no_such_question";
    this.pendingAsk.cancel();
    this.pendingAsk = undefined;
    if (body.allow && body.share) this.shareable = { ...this.shareable, ...body.share };
    this.leg?.answerAsk(body.questionId, body.allow);
    return "ok";
  }

  /** 사용자가 끊었다. */
  hangup(): void {
    this.end("user_hangup");
  }

  /** 사용자 폰으로 넘기기. 넘길 수 없는 통화면 false. */
  handoff(): boolean {
    if (this.ended || this.plan.mode !== "support" || this.plan.handoffTo === undefined || this.leg === undefined) return false;
    this.leg.handoff(this.plan.handoffTo);
    return true;
  }

  /** 포트 오류 (dial 실패 등). 다시 걸지 않는다. */
  fail(): void {
    this.end("error");
  }

  private startAsk(questionId: string): void {
    this.pendingAsk?.cancel();
    const cancel = this.clock.setTimeout(() => {
      this.pendingAsk = undefined;
      if (this.ended) return;
      this.emit({ type: "line", side: "yongi", text: PHRASE_ASK_TIMEOUT });
      this.speak(PHRASE_ASK_TIMEOUT);
      this.end("no_progress");
    }, ASK_USER_TIMEOUT_SEC * 1000);
    this.pendingAsk = { questionId, cancel };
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

  /** 1초마다: 통화 길이(대기 제외)와 대기 상한을 코드로 강제한다. 모델이나 포트가 넘겨도 끊는다. */
  private tick(): void {
    if (this.ended) return;
    this.accrue();
    if (this.answeredAtMs === undefined) return;
    if (this.onHold && this.clock.now() - this.holdStartMs >= this.plan.limits.maxHoldSec * 1000) {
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

  private emit(draft: CallEventDraft): void {
    if (this.ended) return;
    this.seq += 1;
    const event = CallEventSchema.parse({ ...draft, callRef: this.plan.callRef, seq: this.seq, atMs: this.clock.now() });
    this.out(event);
  }
}
