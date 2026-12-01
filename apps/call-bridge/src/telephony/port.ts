import type { CallEvent, CallPlan } from "@yongi/shared";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** 포트가 올리는 사건. callRef, seq, atMs는 CallSession이 붙인다. */
export type CallEventDraft = DistributiveOmit<CallEvent, "callRef" | "seq" | "atMs">;

/** 열린 통화 한 갈래. 세션이 이것으로 말하고, 끊고, 사용자 말을 넣는다. */
export interface CallLeg {
  /** 상대에게 이 글을 말한다 (첫마디는 plan.firstLine 그대로). */
  speak(text: string): void;
  /** 끊는다. 말하던 중이면 말을 끝낸 뒤에 끊는다 (speak 다음에 hangup이 와도 말이 잘리지 않는다). */
  hangup(): void;
  /** 사용자 끼어들기 글을 통화에 넣는다 (`inject { kind: 'interject' }`). 첫마디 고지 뒤에만 온다. */
  interject(text: string): void;
  /** `ask_user`의 답이 왔다. 포트는 allow에 따라 통화를 이어 간다. */
  answerAsk(questionId: string, allow: boolean): void;
  /** 사용자 폰으로 넘긴다. to는 plan.handoffTo (넘기기 번호 목록 확인을 마친 값). */
  handoff(to: string): void;
}

/**
 * 포트가 일을 벌이기 전에 세션에 묻는 문 (CLAUDE.md 12, call-agent.md "상한은 브리지 코드가 강제").
 * 포트 계약 (MUST):
 * - 번호를 누르기 전에 `approveDigits()`를 부르고, false면 누르지 않는다. 세션이 maxDigits를 세고, 넘으면 통화를 끝낸다.
 *   승인 없이 올라온 dtmf 사건은 세션이 규칙 위반으로 끊는다.
 * - 용이가 말하는 것(모델 음성, 장면의 용이 말)은 `speechReleased()`가 true일 때만 보낸다. 세션이 plan.firstLine을 먼저 말한 뒤에 true가 된다.
 *   받는 쪽 말과 자동응답 소리는 이 문과 상관없이 올릴 수 있다.
 */
export interface CallGate {
  approveDigits(): boolean;
  speechReleased(): boolean;
}

export type DialRequest = { to: string; plan: CallPlan };

/**
 * 전화 포트 (demo-twilio.md "확장 지점"). `dial`은 CallManager만 부른다. 부르기 전에 번호 목록 확인(assertNumberAllowed)을 마친다 (C12).
 * `emit`은 이 통화의 사건을 올리는 길이다. 재발신, 재시도를 하지 않는다: dial이 던지면 그 통화는 끝난 것이다.
 * 위 CallGate 계약을 지킨다. 포트 안에서 일어나는 모든 발신(첫 전화, 넘기기 두 번째 다리)은 세션이 승인한 번호로만 간다.
 */
export interface Telephony {
  readonly kind: "twilio" | "mock" | "scripted";
  dial(req: DialRequest, emit: (draft: CallEventDraft) => void, gate: CallGate): Promise<CallLeg>;
}
