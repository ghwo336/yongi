/**
 * 에이전트 도구 허용 목록 (agent-runtime.md "도구 허용 목록": 이 목록 밖 도구는 없다). 도구 정의는 `modules/agent/tools/` 한 곳에만 둔다.
 * 돈을 옮기거나 전화를 직접 거는 도구는 없다: ★ 도구는 초안과 카드까지다 (결제와 전화 발신은 사용자가 카드 버튼을 누른 뒤 서버가 확인 토큰을 검사하고서만).
 * 새 도구는 결정 기록과 리뷰가 필요하다. 구독, 중고 도구 다섯은 Y-24로 더했다.
 */
export const AGENT_TOOL_NAMES = [
  "get_context",
  "get_limits",
  "list_errands",
  "search_services",
  "get_offer",
  "read_calendar",
  "ask_user",
  "draft_errand",
  "draft_call",
  "propose_limit_change",
  "propose_cancel",
  // Y-24: 구독과 중고 (모두 카드만이거나 걸러서만 적히는 말, 돈과 전화를 직접 움직이지 않는다)
  "draft_subscription",
  "cancel_subscription_card",
  "draft_listing",
  "draft_want",
  "peer_answer",
  // 2026-12-09: 판매자 용이가 모르는 것을 판매자에게 묻고(peer_ask_owner, 용이끼리 차례만), 판매자의 답을 이야기로 잇는다(peer_relay_answer, 열린 물음이 있는 사용자 차례만). 글만 쓰고 돈, 전화 없음
  "peer_ask_owner",
  "peer_relay_answer",
  // Y-33 (2026-12-08): 쓰기 확인 카드만 띄운다. 쓰기 직접 실행은 허용 목록에 없다
  "propose_write",
] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export function isAllowedTool(name: string): name is AgentToolName {
  return (AGENT_TOOL_NAMES as readonly string[]).includes(name);
}
