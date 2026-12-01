import { SCENE_TEXT_MISSING } from "../phrases";

/**
 * 연출 모드 장면 (demo-twilio.md "연출 모드"). 흐름은 product/errands/call-shop.md, call-refund.md의 단계와 예외 표를 따른다.
 * 위키에 장면 대본(받는 쪽 말, 누를 번호)이 없다. 없는 글을 만들지 않고 SCENE_TEXT_MISSING으로 남긴다.
 * 이 값이 남은 장면은 재생하지 않는다 (scripted.ts). 위키에 대본이 생기면 아래 자리를 채운다.
 */
export type SceneStep = { afterMs: number } & (
  | { kind: "status"; status: "dialing" | "ringing" | "in_call" | "ivr" | "on_hold" | "with_agent" | "wrapping_up" }
  /** 받는 쪽 한 줄 */
  | { kind: "other"; text: string }
  /** 용이가 plan.questions[index].text를 묻는다 (글은 계획에서) */
  | { kind: "yongi_question"; index: number }
  /** plan.questions[index].id의 답 기록 */
  | { kind: "record_answer"; index: number; answer: string }
  | { kind: "dtmf"; digits: string }
  /** 앱에 묻는 카드. 답이 오면(await_answer) 이어 간다 */
  | { kind: "ask_user"; id: string; question: string; shareKey?: string }
  | { kind: "await_answer" }
  | { kind: "handoff_requested"; reason: string }
  | { kind: "end"; reason: "completed" | "no_answer" | "declined_ai" | "ivr_stuck" | "hold_timeout" | "max_duration" }
);

export type Scene = { id: string; mode: "shop" | "support"; steps: SceneStep[] };

const M = SCENE_TEXT_MISSING;

/** 안 받음 (call-shop.md 예외 "안 받음, 통화 중"). 글이 필요 없어 그대로 재생된다. */
export const SHOP_NO_ANSWER: Scene = {
  id: "shop-no-answer",
  mode: "shop",
  steps: [
    { afterMs: 0, kind: "status", status: "dialing" },
    { afterMs: 1500, kind: "status", status: "ringing" },
    { afterMs: 12000, kind: "end", reason: "no_answer" },
  ],
};

/** 가게 문의 (call-shop.md 흐름 4~6). 받는 쪽 말과 답은 위키에 없다. */
export const SHOP_INQUIRY: Scene = {
  id: "shop-inquiry",
  mode: "shop",
  steps: [
    { afterMs: 0, kind: "status", status: "dialing" },
    { afterMs: 1500, kind: "status", status: "ringing" },
    { afterMs: 2500, kind: "status", status: "in_call" },
    { afterMs: 1500, kind: "other", text: M },
    { afterMs: 1500, kind: "yongi_question", index: 0 },
    { afterMs: 2500, kind: "other", text: M },
    { afterMs: 800, kind: "record_answer", index: 0, answer: M },
    { afterMs: 800, kind: "status", status: "wrapping_up" },
    { afterMs: 800, kind: "end", reason: "completed" },
  ],
};

/** 고객센터 환불 (call-refund.md 흐름 4~8). 눌러야 할 번호, 상담원 말, 앱에 띄울 shareKey는 위키에 없다. */
export const REFUND_SUPPORT: Scene = {
  id: "refund-support",
  mode: "support",
  steps: [
    { afterMs: 0, kind: "status", status: "dialing" },
    { afterMs: 1500, kind: "status", status: "ringing" },
    { afterMs: 2500, kind: "status", status: "ivr" },
    { afterMs: 2000, kind: "dtmf", digits: M },
    { afterMs: 1500, kind: "status", status: "on_hold" },
    { afterMs: 8000, kind: "status", status: "with_agent" },
    { afterMs: 1500, kind: "other", text: M },
    { afterMs: 1500, kind: "yongi_question", index: 0 },
    { afterMs: 2500, kind: "ask_user", id: "scene-ask-1", question: M, shareKey: M },
    { afterMs: 0, kind: "await_answer" },
    { afterMs: 1500, kind: "record_answer", index: 0, answer: M },
    { afterMs: 800, kind: "status", status: "wrapping_up" },
    { afterMs: 800, kind: "end", reason: "completed" },
  ],
};

export const BUNDLED_SCENES: readonly Scene[] = [SHOP_NO_ANSWER, SHOP_INQUIRY, REFUND_SUPPORT];

export function sceneHasMissingText(scene: Scene): boolean {
  return JSON.stringify(scene).includes(SCENE_TEXT_MISSING);
}
