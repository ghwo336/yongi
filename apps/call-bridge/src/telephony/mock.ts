import type { Clock } from "../clock";
import type { CallEventDraft, CallLeg, DialRequest, Telephony } from "./port";

/** 목 전화 포트. 진짜 전화 없음. 시험은 `calls`의 통화를 손으로 움직이고, `pnpm dev:call-bridge`는 자동 모드로 거는 중, 울림, 연결까지만 흘린다. */
export type MockCall = {
  req: DialRequest;
  emit: (draft: CallEventDraft) => void;
  spoken: string[];
  interjected: string[];
  answers: { questionId: string; allow: boolean }[];
  handoffTo?: string;
  hungUp: boolean;
};

export class MockTelephony implements Telephony {
  readonly kind = "mock" as const;
  readonly calls: MockCall[] = [];
  /** true면 다음 dial은 던진다 (전화망 오류 시험). 다시 걸지 않는다. */
  failNextDial = false;

  constructor(private readonly opts: { auto?: { clock: Clock; stepMs: number } } = {}) {}

  dial(req: DialRequest, emit: (draft: CallEventDraft) => void): Promise<CallLeg> {
    if (this.failNextDial) {
      this.failNextDial = false;
      return Promise.reject(new Error("mock dial failure"));
    }
    const call: MockCall = { req, emit, spoken: [], interjected: [], answers: [], hungUp: false };
    this.calls.push(call);
    const leg: CallLeg = {
      speak: (t) => void call.spoken.push(t),
      hangup: () => {
        call.hungUp = true;
      },
      interject: (t) => {
        call.interjected.push(t);
        if (this.opts.auto) emit({ type: "line", side: "yongi", text: t });
      },
      answerAsk: (questionId, allow) => void call.answers.push({ questionId, allow }),
      handoff: (to) => {
        call.handoffTo = to;
        if (this.opts.auto) {
          emit({ type: "status", status: "handoff" });
          emit({ type: "ended", reason: "handed_off", durationSec: 0 });
        }
      },
    };
    const auto = this.opts.auto;
    if (auto) {
      emit({ type: "status", status: "dialing" });
      auto.clock.setTimeout(() => emit({ type: "status", status: "ringing" }), auto.stepMs);
      auto.clock.setTimeout(() => emit({ type: "status", status: "in_call" }), auto.stepMs * 2);
    }
    return Promise.resolve(leg);
  }
}
