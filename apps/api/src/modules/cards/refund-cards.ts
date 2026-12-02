import type { ConfirmCard, FactLine, LiveCardView } from "@yongi/shared";
import { formatKstDate, withParticle } from "@yongi/shared";
import { durationText } from "./call-cards";
import type { ErrandRecord, StoredCall } from "./errand-record";

/**
 * 고객센터 환불 전화 카드 글 (RefundConfirm 말고: RefundWait, RefundCall, RefundAsk, RefundHandoff, HandoffDone, RefundTimeout, RefundDone, RefundCheck 보드 그대로).
 * 보드에 없는 칸(자동응답 듣는 중 같은 단계 글)은 만들지 않고 줄을 비운다.
 */

/** 환불 전화의 받아 적을 것 (RefundDone 보드의 줄 이름). 질문 id는 고정이고 글은 보드의 줄 이름 그대로다. */
export const REFUND_QUESTIONS = [
  { id: "ticket", text: "접수번호" },
  { id: "amount", text: "환불 금액" },
  { id: "refund_to", text: "돌아오는 곳" },
  { id: "when", text: "언제" },
] as const;

export type RefundProgress = { callRef: string; startedAtMs: number; status: string; transcript: { side: "yongi" | "other"; text: string }[]; dtmfCount: number };

/** 진행 카드: 기다리는 중(RefundWait), 상담원과 통화 중(RefundCall), 넘기는 중(RefundHandoff). */
export function refundLiveCard(errand: ErrandRecord, call: StoredCall, p: RefundProgress): LiveCardView {
  const base = { errandId: errand.id, icon: "phone" as const, sub: call.label, callRef: p.callRef };
  if (p.status === "handoff") return { ...base, state: "handoff", title: "내 폰으로 넘기는 중", transcript: p.transcript.slice(-4) };
  if (p.status === "in_call" || p.status === "with_agent" || p.status === "wrapping_up") {
    return {
      ...base,
      state: "calling",
      title: "상담원과 통화 중",
      startedAtMs: p.startedAtMs,
      ...(p.status === "wrapping_up" ? {} : { interject: { callRef: p.callRef } }),
      transcript: p.transcript.slice(-4),
      ...(call.handoff === true ? { handoff: { label: "상담원이 본인을 찾으면", button: { label: "내가 받을래", action: { do: "handoff" as const } } } } : {}),
    };
  }
  return {
    ...base,
    state: "waiting",
    title: "고객센터 기다리는 중",
    startedAtMs: p.startedAtMs,
    // 단계 줄은 시안에 있는 것만: 대기 중일 때, 메뉴를 골랐으면(번호를 눌렀으면) 그 줄과 기다리는 줄
    ...(p.status === "on_hold"
      ? { checks: [...(p.dtmfCount > 0 ? [{ state: "pass" as const, text: "자동응답에서 환불 메뉴 골랐어요" }] : []), { state: "wait" as const, text: "상담원 연결 기다리는 중" }] }
      : {}),
    actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }],
  };
}

/** 끝난 진행 카드: 넘겼어요(HandoffDone), 통화 끝(RefundTimeout, RefundDone). */
export function refundDoneLiveCard(errand: ErrandRecord, reason: string, durationSec: number): LiveCardView {
  if (reason === "handed_off") return { errandId: errand.id, state: "done", icon: "phone", title: "내 폰으로 넘겼어요", sub: "상담원과 직접 통화 중" };
  return { errandId: errand.id, state: "done", icon: "phone", title: "고객센터 통화 끝", sub: durationText(durationSec) };
}

/**
 * 통화 중 물음 (RefundAsk): 말해 줘 / 말하지 마. 토큰 없음, 60초 안에 답한다.
 * 위키 문서는 `action: none`에 `expiresAtMs`를 쓰지만 shared 카드 스키마는 none 카드에 `expiresAtMs`를 금지한다: 카드에는 싣지 않고 60초 창은 서버가 지킨다 (calls의 pendingAsk).
 * 세 번째 인자는 부르는 쪽 모양을 지키려고 받고 쓰지 않는다.
 */
export function refundAskCard(errand: ErrandRecord, askedLabel: string, _expiresAtMs?: number): ConfirmCard {
  return {
    errandId: errand.id,
    action: "none",
    variant: "blocked",
    say: "상담원이 " + withParticle(askedLabel, "을/를") + " 물어용. 말해도 될까용?",
    lines: [{ label: "물어본 것", value: askedLabel }],
    notes: [],
    primary: { label: "말해 줘", action: { do: "answer", optionId: "allow" } },
    secondary: { label: "말하지 마", action: { do: "answer", optionId: "deny" } },
    order: "primary-first",
  };
}

/** 대기 상한 (RefundTimeout). 분 글은 서버 설정(대기 상한)에서 온다. `menuReached`: 번호를 눌러 메뉴까지 갔다. */
export function refundTimeoutCard(errand: ErrandRecord, maxHoldMin: number, menuReached: boolean): ConfirmCard {
  const lines: FactLine[] = [{ label: "기다린 시간", value: maxHoldMin + "분" }];
  if (menuReached) lines.push({ label: "자동응답", value: "환불 메뉴까지 갔어요" });
  return {
    errandId: errand.id,
    action: "none",
    variant: "blocked",
    say: maxHoldMin + "분 기다려도 상담원이 안 받았어용.",
    lines,
    notes: [],
    primary: { label: "다시 걸어 줘", action: { do: "send", text: "다시 걸어 줘" } },
    secondary: { label: "그만할래", action: { do: "send", text: "그만할래" } },
    order: "primary-first",
  };
}

/**
 * 통화 끝 요약 카드 (RefundDone). 줄 값은 통화에서 받아 적은 답만이고, 받지 못한 줄은 만들지 않는다.
 * 접수번호가 없으면 "접수번호는 못 받았어용" (call-refund.md 예외 표)이고 환불을 기다리는 말(돈 들어오면 알려 드릴게용)은 하지 않는다.
 */
export function refundDoneCard(errand: ErrandRecord, answers: Record<string, string>): ConfirmCard {
  const ticket = answers["ticket"];
  const lines: FactLine[] = REFUND_QUESTIONS.flatMap((q) => (answers[q.id] === undefined ? [] : [{ label: q.text, value: answers[q.id] as string }]));
  return {
    errandId: errand.id,
    action: "none",
    variant: "result",
    say: ticket === undefined ? "접수번호는 못 받았어용." : "통화 끝났어용! 환불 접수돼 있대용.",
    lines,
    notes: ticket === undefined ? [] : [{ icon: "bell", text: "돈 들어오면 알려 드릴게용", chain: false }],
    primary: { label: "고마워", action: { do: "send", text: "고마워" } },
    secondary: { label: "통화 내용 보기", action: { do: "open", to: "errands/[id]", id: errand.id } },
    order: "secondary-first",
  };
}

/** "환불 들어왔어용?" (RefundCheck). 금액과 약속한 날은 통화 기록에서 옮긴 값이고, 없으면 그 줄은 없다. */
export function refundCheckCard(errand: ErrandRecord, title: string, amount: string | undefined, promisedAtMs: number | undefined): ConfirmCard {
  const lines: FactLine[] = [];
  if (amount !== undefined) lines.push({ label: "환불 금액", value: amount });
  if (promisedAtMs !== undefined) lines.push({ label: "약속한 날", value: formatKstDate(promisedAtMs) });
  return {
    errandId: errand.id,
    action: "none",
    variant: "blocked",
    // 용건 글이 이미 "환불"로 끝나면 그대로 ("취소한 항공권 환불 들어왔어용?"), 아니면 "환불"을 붙인다 ("제주 항공권 환불 들어왔어용?")
    say: (title.endsWith("환불") ? title : title + " 환불") + " 들어왔어용?",
    lines,
    notes: [],
    primary: { label: "들어왔어", action: { do: "answer", optionId: "received" } },
    secondary: { label: "아직이야", action: { do: "answer", optionId: "not_yet" } },
    order: "primary-first",
  };
}
