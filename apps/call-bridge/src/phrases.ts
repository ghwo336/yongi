/**
 * 위키에 적힌 고정 문장과 상수. 출처를 줄마다 적는다. 위키에 없는 문장은 여기에 만들어 넣지 않는다.
 */

/** 첫마디 AI 고지가 들어 있어야 하는 말 (shared.md CallPlan.firstLine 템플릿 "...AI 비서 {용이 이름}예요..."). 문장 자체는 서버 템플릿이 만들고 브리지는 그대로 읽는다. */
export const DISCLOSURE_MARKER = "AI 비서";

/** call-agent.md `ask_user`: 답이 올 때까지 최대 60초. */
export const ASK_USER_TIMEOUT_SEC = 60;
/** call-agent.md `ask_user`: 넘으면 상대에게 하는 말. */
export const PHRASE_ASK_TIMEOUT = "나중에 다시 연락드릴게요";
/** call-agent.md `ask_user`: 기다리는 동안 상대에게 하는 말. */
export const PHRASE_ASK_WAIT = "잠시만요, 확인하고 말씀드릴게요";

/** 위키에 아직 없는 장면 글 자리. 이 값이 남은 장면은 재생하지 않는다 (telephony/scripted.ts). */
export const SCENE_TEXT_MISSING = "@@MISSING_SCENE_TEXT@@";
