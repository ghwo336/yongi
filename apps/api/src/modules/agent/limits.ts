/**
 * 한 차례의 상한 (agent-runtime.md "루프" 2번, "인젝션 방어"). 도구 호출이 이 값을 넘으면 서버가 더 부르지 않는다 (LLM이 속아도 피해 상한).
 * 쿨다운은 위키가 "설정값, 기본 30초"라고 했지만 설정 키가 아직 없어 상수로 둔다 (보고 대상).
 */
export const MAX_TOOL_CALLS = 10;
/** "카드를 만드는 도구"(★)는 한 메시지에 이만큼까지. */
export const MAX_CARD_TOOLS = 2;
/** 같은 서비스의 결제 카드를 이 시간 안에 또 만들지 않는다. */
export const PAY_CARD_COOLDOWN_MS = 30_000;
