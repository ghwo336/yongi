/**
 * 에이전트 도구 허용 목록 (agent-runtime.md "도구 허용 목록": 이 목록 밖 도구는 없다). 도구 정의는 `modules/agent/tools/` 한 곳에만 둔다.
 * 돈을 옮기거나 전화를 직접 거는 도구는 없다: ★ 도구는 초안과 카드까지다 (결제와 전화 발신은 사용자가 카드 버튼을 누른 뒤 서버가 확인 토큰을 검사하고서만).
 * 새 도구는 결정 기록과 리뷰가 필요하다. 구독, 중고 도구 다섯은 Y-24로, 흥정 도구 셋은 Y-41로 더했다.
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
  // 2026-12-11b DR-112: 중고 매물 내리기, 구하기 그만두기 확인 카드만 띄운다 (사용자 말의 차례만). 내리기는 사용자가 카드를 누른 뒤 앱이 한다, 돈 없음
  "market_takedown_card",
  "peer_answer",
  // 2026-12-09: 판매자 용이가 모르는 것을 판매자에게 묻는다(peer_ask_owner, 용이끼리 차례만). 글만 쓰고 돈, 전화 없음.
  // 판매자의 답은 모델이 잇지 않는다: 인용 카드의 답하기로 보낸 말(`replyTo`)을 서버가 전한다 (DR-102, Y-39)
  "peer_ask_owner",
  // Y-41 (2026-12-10): 용이끼리 흥정 (용이끼리 차례만). 값을 서버 규칙으로 검사해 이야기에 적을 뿐, 돈, 전화, 결제 카드를 움직이지 않는다.
  // 받아들이면 지금까지의 성사 길(판매자 "이대로 팔래" 카드, 구매자 결제 카드는 사람이 누른 뒤)로 이어진다
  "peer_offer",
  "peer_accept",
  "peer_walk_away",
  // Y-33 (2026-12-08): 쓰기 확인 카드만 띄운다. 쓰기 직접 실행은 허용 목록에 없다
  "propose_write",
] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

/** 흥정 도구 (Y-41, 용이끼리 차례만). */
export const PEER_HAGGLE_TOOLS = ["peer_offer", "peer_accept", "peer_walk_away"] as const satisfies readonly AgentToolName[];
/** 용이끼리 차례에서만 주는 도구. 사용자 말의 차례(agent.service)와 실제 모델 벤치(llm-bench-cli)에서는 뺀다. */
export const PEER_ONLY_TOOLS: ReadonlySet<string> = new Set<AgentToolName>(["peer_answer", "peer_ask_owner", ...PEER_HAGGLE_TOOLS]);

export function isAllowedTool(name: string): name is AgentToolName {
  return (AGENT_TOOL_NAMES as readonly string[]).includes(name);
}
