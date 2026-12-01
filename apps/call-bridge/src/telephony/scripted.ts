import type { CallPlan } from "@yongi/shared";
import type { Clock } from "../clock";
import { sceneHasMissingText, REFUND_SUPPORT, SHOP_INQUIRY, type Scene, type SceneStep } from "./scenes";
import type { CallEventDraft, CallGate, CallLeg, DialRequest, Telephony } from "./port";

export class SceneTextMissingError extends Error {
  constructor(public readonly sceneId: string) {
    super("장면 " + sceneId + "에 위키에 없는 글(SCENE_TEXT_MISSING)이 남아 있어 재생하지 않는다");
    this.name = "SceneTextMissingError";
  }
}

const defaultPick = (plan: CallPlan): Scene => (plan.mode === "support" ? REFUND_SUPPORT : SHOP_INQUIRY);

/**
 * 연출 모드 (TELEPHONY=scripted): 진짜 전화 없이 녹화 장면이 같은 사건을 흘린다. 행사장 네트워크 비상용 (demo-twilio.md).
 * 장면은 시각만 정해 두고, 사용자 끼어들기는 받아 두기만 한다 (녹화라 바뀌지 않는다). 연출 모드임을 화면에 진짜 통화로 쓰지 않는 일은 앱, 서버 몫이다.
 */
export class ScriptedTelephony implements Telephony {
  readonly kind = "scripted" as const;

  constructor(
    private readonly clock: Clock,
    private readonly pick: (plan: CallPlan) => Scene = defaultPick,
  ) {}

  dial(req: DialRequest, emit: (draft: CallEventDraft) => void, gate: CallGate): Promise<CallLeg> {
    const scene = this.pick(req.plan);
    if (sceneHasMissingText(scene)) return Promise.reject(new SceneTextMissingError(scene.id));
    const { plan } = req;
    const cancels: (() => void)[] = [];
    let stopped = false;
    let rest: SceneStep[] = [...scene.steps];

    const draftOf = (step: SceneStep): CallEventDraft | undefined => {
      switch (step.kind) {
        case "status":
          return { type: "status", status: step.status };
        case "other":
          return { type: "line", side: "other", text: step.text };
        case "yongi_question": {
          const q = plan.questions[step.index];
          return q ? { type: "line", side: "yongi", text: q.text } : undefined;
        }
        case "record_answer": {
          const q = plan.questions[step.index];
          return q ? { type: "answer", questionId: q.id, answer: step.answer } : undefined;
        }
        case "dtmf":
          return { type: "dtmf", digits: step.digits };
        case "ask_user":
          return { type: "ask_user", questionId: step.id, question: step.question, ...(step.shareKey ? { shareKey: step.shareKey } : {}) };
        case "handoff_requested":
          return { type: "handoff_requested", reason: step.reason };
        case "end":
          return { type: "ended", reason: step.reason, durationSec: 0 };
        case "await_answer":
          return undefined;
      }
    };

    /** 포트 계약 (port.ts CallGate): 번호는 승인 뒤에만, 용이 말은 첫마디 뒤에만. 막히면 그 사건은 보내지 않는다. */
    const send = (draft: CallEventDraft): void => {
      if (draft.type === "dtmf" && !gate.approveDigits()) return;
      const yongiSpeech = (draft.type === "line" && draft.side === "yongi") || draft.type === "ask_user" || draft.type === "handoff_requested";
      if (yongiSpeech && !gate.speechReleased()) return;
      emit(draft);
    };

    const run = (): void => {
      let delay = 0;
      while (rest.length > 0 && !stopped) {
        const step = rest.shift() as SceneStep;
        delay += step.afterMs;
        if (step.kind === "await_answer") return; // 답이 올 때까지 멈춘다 (answerAsk가 이어 간다)
        const draft = draftOf(step);
        if (draft) cancels.push(this.clock.setTimeout(() => !stopped && send(draft), delay));
      }
    };
    const stop = (): void => {
      stopped = true;
      cancels.forEach((c) => c());
    };

    const leg: CallLeg = {
      speak: () => undefined,
      hangup: stop,
      interject: () => undefined,
      answerAsk: (_id, allow) => {
        if (!allow) rest = rest.filter((s) => (s.kind === "status" && s.status === "wrapping_up") || s.kind === "end");
        run();
      },
      handoff: () => {
        stop();
        emit({ type: "status", status: "handoff" });
        emit({ type: "ended", reason: "handed_off", durationSec: 0 });
      },
    };
    run();
    return Promise.resolve(leg);
  }
}
