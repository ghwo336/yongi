import type { CallEvent, CallPlan } from "@yongi/shared";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** 포트가 올리는 사건. callRef, seq, atMs는 CallSession이 붙인다. */
export type CallEventDraft = DistributiveOmit<CallEvent, "callRef" | "seq" | "atMs">;

/** 열린 통화 한 갈래. 세션이 이것으로 말하고, 끊고, 사용자 말을 넣는다. */
export interface CallLeg {
  /** 상대에게 이 글을 말한다 (첫마디는 plan.firstLine 그대로). */
  speak(text: string): void;
  hangup(): void;
  /** 사용자 끼어들기 글을 통화에 넣는다 (`inject { kind: 'interject' }`). */
  interject(text: string): void;
  /** `ask_user`의 답이 왔다. 포트는 allow에 따라 통화를 이어 간다. */
  answerAsk(questionId: string, allow: boolean): void;
  /** 사용자 폰으로 넘긴다. to는 plan.handoffTo (번호 목록 확인을 마친 값). */
  handoff(to: string): void;
}

export type DialRequest = { to: string; plan: CallPlan };

/**
 * 전화 포트 (demo-twilio.md "확장 지점"). `dial`은 CallManager만 부른다. 부르기 전에 번호 목록 확인(assertNumberAllowed)을 마친다 (C12).
 * `emit`은 이 통화의 사건을 올리는 길이다. 재발신, 재시도를 하지 않는다: dial이 던지면 그 통화는 끝난 것이다.
 */
export interface Telephony {
  readonly kind: "twilio" | "mock" | "scripted";
  dial(req: DialRequest, emit: (draft: CallEventDraft) => void): Promise<CallLeg>;
}
