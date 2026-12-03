import type { ChatEvent, ConfirmCard, FactLine, LiveCardView } from "@yongi/shared";
import { CALL_HOURS_KST, formatKstTime, kstParts, withParticle } from "@yongi/shared";
import type { ErrandRecord, StoredCall } from "./errand-record";

/**
 * 전화 카드 글 (CallConfirm, CallBlocked, Call, CallDone, CallNoAnswer, CallDeclined 보드와 errors.md "용이 말" 그대로).
 * 보드가 없는 끝(자동응답 못 넘김, 대기 상한)은 errors.md의 용이 말과 NoAnswer 보드의 버튼을 그대로 썼다 (시안 요청 대상).
 */

/** 가게에 전화할 수 있는 시간대는 shared 설정 `CALL_HOURS_KST` 하나가 원본이다 (consent.md 기본 9시~21시). 아래 글은 보드의 "오전 9시부터 오후 9시까지"이고, 값이 바뀌면 시험이 어긋남을 잡는다. */
const HOURS_TEXT = "오전 9시부터 오후 9시까지";
const KST_OFFSET_MS = 9 * 3600_000;
const DAY_MS = 24 * 3600_000;

/** 지금 이후 가장 가까운 시간대 시작 (KST 9시) 시각. 지금이 시간대 안이면 지금. */
export function nextCallWindowStartMs(nowMs: number): number {
  const p = kstParts(nowMs);
  if (p.hour >= CALL_HOURS_KST.startHour && p.hour < CALL_HOURS_KST.endHour) return nowMs;
  const dayStart = Math.floor((nowMs + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS;
  const today = dayStart + CALL_HOURS_KST.startHour * 3600_000;
  return nowMs < today ? today : today + DAY_MS;
}

export function inCallWindow(ms: number): boolean {
  const h = kstParts(ms).hour;
  return h >= CALL_HOURS_KST.startHour && h < CALL_HOURS_KST.endHour;
}

/** "1분 42초", "18초", "2분". */
export function durationText(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return s + "초";
  return s === 0 ? m + "분" : m + "분 " + s + "초";
}

const withId = (errand: ErrandRecord, rest: Omit<ConfirmCard, "errandId">): ConfirmCard => ({ errandId: errand.id, ...rest });

/** 걸기 전 확인: 가게는 CallConfirm, 고객센터(support)는 RefundConfirm (체크 칸, 본인 통화 줄). */
export function callConfirmCard(errand: ErrandRecord, call: StoredCall, token: string, expiresAtMs: number): ConfirmCard {
  const share = (call.share ?? []).map((s) => ({ key: s.key, label: s.label, on: true }));
  if (call.mode === "support") {
    return withId(errand, {
      action: "call",
      variant: "call",
      say: call.label + "에 전화해서 환불 받아 볼게용. 이렇게 걸어도 될까용?",
      lines: [
        { label: "받는 곳", value: call.label },
        { label: "부탁할 것", value: call.purpose },
      ],
      ...(share.length === 0 ? {} : { shareable: share }),
      // 판 밖 줄: 아이콘 없이 읽히는 글. 넘기기 번호가 없으면 약속할 수 없어 줄을 뺀다
      notes: call.handoff === true ? [{ icon: "info", text: "상담원이 본인 통화를 원하면 바로 넘겨 드릴게용", chain: false }] : [],
      primary: { label: "걸어 줘", action: { do: "confirm" } },
      secondary: { label: "안 할래", action: { do: "decline" } },
      order: "primary-first",
      consentToken: token,
      expiresAtMs,
    });
  }
  return withId(errand, {
    action: "call",
    variant: "call",
    say: "이렇게 걸어도 될까용? 처음에 AI라고 먼저 밝힐게용.",
    lines: [
      { label: "받는 곳", value: call.label + " " + call.numberDisplay },
      { label: "물어볼 것", value: call.questions.map((q) => q.text).join(", ") },
      { label: "보이는 번호", value: "용이 전화번호 (회사 번호)" },
    ],
    ...(share.length === 0 ? {} : { shareable: share }),
    notes: [],
    primary: { label: "걸어 줘", action: { do: "confirm" } },
    secondary: { label: "안 할래", action: { do: "decline" } },
    order: "primary-first",
    consentToken: token,
    expiresAtMs,
  });
}

/** 시간대 밖 (CallBlocked 위 카드): 다시 걸 시각에 묶인 새 확인 카드. `startAtMs`는 그 시각. */
export function callOutsideHoursCard(errand: ErrandRecord, call: StoredCall, startAtMs: number, nowMs: number, token: string, expiresAtMs: number): ConfirmCard {
  const sameDay = Math.floor((startAtMs + KST_OFFSET_MS) / DAY_MS) === Math.floor((nowMs + KST_OFFSET_MS) / DAY_MS);
  const day = sameDay ? "오늘" : "내일";
  return withId(errand, {
    action: "call",
    variant: "call",
    say: "지금은 전화할 수 없는 시간이에용. " + day + " 아침 9시에 걸까용?",
    lines: [
      { label: "받는 곳", value: call.label },
      { label: "걸 수 있는 시간", value: HOURS_TEXT },
    ],
    notes: [],
    primary: { label: day + " 9시에 걸어 줘", action: { do: "confirm" } },
    secondary: { label: "안 할래", action: { do: "decline" } },
    order: "primary-first",
    consentToken: token,
    expiresAtMs,
  });
}

/** 하루 상한, 간격, 번호 목록 밖 (CallBlocked 아래 카드: 버튼 하나, 흰 판 없음). say는 errors.md "용이 말". */
export function callSingleButtonCard(errand: ErrandRecord, code: "CALL_DAILY_CAP" | "CALL_COOLDOWN" | "CALL_NUMBER_NOT_ALLOWED"): ConfirmCard {
  const say = code === "CALL_NUMBER_NOT_ALLOWED" ? "그 번호는 아직 걸 수 없어용." : code === "CALL_DAILY_CAP" ? "오늘은 전화를 많이 했어용. 내일 다시 해 줄게용." : "오늘은 전화를 많이 했어용.";
  return withId(errand, {
    action: "none",
    variant: "blocked",
    say,
    lines: [],
    notes: [],
    // 버튼 하나는 primary로 (call-blocked.md: secondary 없이 primary만 있으면 앱이 보조 모양으로 꽉 채워 그린다)
    primary: { label: "알겠어", action: { do: "send", text: "알겠어" } },
  });
}

/** 통화 중 진행 카드 (Call, CallInterject 보드). 사람과 통화 중(`in_call`, `with_agent`)이면 입력창이 끼어들기로 바뀐다. */
export function callLiveCard(errand: ErrandRecord, call: StoredCall, input: { callRef: string; startedAtMs: number; status: string; transcript: { side: "yongi" | "other"; text: string }[] }): LiveCardView {
  const talking = input.status === "in_call" || input.status === "with_agent";
  return {
    errandId: errand.id,
    state: "calling",
    icon: "phone",
    title: withParticle(call.label, "과/와") + " 통화 중",
    sub: call.numberDisplay,
    startedAtMs: input.startedAtMs,
    callRef: input.callRef,
    ...(talking ? { interject: { callRef: input.callRef } } : {}),
    transcript: input.transcript.slice(-4),
  };
}

export type CallEndInput = {
  reason: string;
  durationSec: number;
  startedAtMs: number;
  /** 받아 적은 답 (질문 id -> 답). */
  answers: Record<string, string>;
};

/** 끝난 진행 카드 (CallDone, CallNoAnswer, CallDeclined). */
export function callDoneLiveCard(errand: ErrandRecord, call: StoredCall, input: CallEndInput): LiveCardView {
  const noAnswer = input.reason === "no_answer";
  const base: LiveCardView = {
    errandId: errand.id,
    state: "done",
    icon: "phone",
    title: noAnswer ? call.label + "에 건 전화 끝" : withParticle(call.label, "과/와") + " 통화 끝",
    sub: noAnswer ? "안 받음" : durationText(input.durationSec),
  };
  if (input.reason !== "completed") return base;
  const lines: FactLine[] = call.questions.flatMap((q) => {
    const answer = input.answers[q.id];
    return answer === undefined ? [] : [{ label: q.text, value: answer }];
  });
  return { ...base, ...(lines.length === 0 ? {} : { lines }), actions: [{ label: "통화 내용 보기", action: { do: "open", to: "errands/[id]", id: errand.id } }] };
}

/** 끝난 통화 뒤의 안내 카드 (blocked 사건). 안 받음, 상대가 AI 거절, 자동응답 못 넘김, 대기 상한. 없으면 undefined. */
export function callEndedBlocked(errand: ErrandRecord, call: StoredCall, input: CallEndInput, calledAtMs: number, e164: string): { code: "CALL_NO_ANSWER" | "CALL_DECLINED_AI" | "CALL_IVR_STUCK" | "CALL_HOLD_TIMEOUT"; card: ConfirmCard } | undefined {
  const retry = { label: "다시 걸어 줘", action: { do: "send", text: "다시 걸어 줘" } } as const;
  const stop = { label: "그만할래", action: { do: "dismiss" } } as const;
  const make = (say: string, lines: FactLine[], buttons: Pick<ConfirmCard, "primary" | "secondary">): ConfirmCard =>
    withId(errand, { action: "none", variant: "blocked", say, lines, notes: [], ...buttons, order: "primary-first" });
  switch (input.reason) {
    case "no_answer":
      return {
        code: "CALL_NO_ANSWER",
        card: make(withParticle(call.label, "이/가") + " 전화를 안 받았어용.", [{ label: "건 시각", value: formatKstTime(calledAtMs) }, { label: "기다린 시간", value: durationText(input.durationSec) }], { primary: retry, secondary: stop }),
      };
    case "declined_ai":
      return {
        code: "CALL_DECLINED_AI",
        card: make("AI 전화는 안 받는대용. 직접 거실 수 있게 번호를 알려 드릴게용.", [{ label: "가게", value: call.label }, { label: "번호", value: call.numberDisplay }], {
          primary: { label: "전화 앱으로 걸기", action: { do: "dial", number: e164 } },
          secondary: { label: "괜찮아", action: { do: "dismiss" } },
        }),
      };
    case "ivr_stuck":
      return { code: "CALL_IVR_STUCK", card: make("자동응답에서 길을 못 찾았어용.", [], { primary: retry, secondary: stop }) };
    case "hold_timeout":
      return { code: "CALL_HOLD_TIMEOUT", card: make(Math.max(1, Math.round(input.durationSec / 60)) + "분 기다려도 연결이 안 됐어용.", [], { primary: retry, secondary: stop }) };
    default:
      return undefined;
  }
}

/** 대화 사건으로 싣는 모양. */
export const liveEvent = (live: LiveCardView): ChatEvent => ({ type: "live_card", live });
