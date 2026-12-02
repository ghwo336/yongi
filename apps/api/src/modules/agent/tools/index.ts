import { askUserTool } from "./ask-user.tool";
import { draftCallTool } from "./draft-call.tool";
import { draftListingTool } from "./draft-listing.tool";
import { draftSubscriptionTool } from "./draft-subscription.tool";
import { draftWantTool } from "./draft-want.tool";
import { peerAnswerTool } from "./peer-answer.tool";
import { draftErrandTool } from "./draft-errand.tool";
import { getContextTool } from "./get-context.tool";
import { getLimitsTool } from "./get-limits.tool";
import { getOfferTool } from "./get-offer.tool";
import { listErrandsTool } from "./list-errands.tool";
import { searchServicesTool } from "./search-services.tool";
import type { AgentTool, ToolDeps } from "./tool";

/**
 * 지금 등록하는 도구 열두 개 (agent-runtime.md "도구 허용 목록" 열여섯 개 중).
 * 등록하지 않은 넷:
 * - read_calendar: 구글 캘린더 연결(`withConnection`)이 아직 없다.
 * - cancel_subscription_card: 구독 그만두기 확인 카드와 확인 길(토큰, 경로)이 아직 없다 (subscriptions.cancel은 확인 없이 바로 그만둔다).
 * - propose_limit_change, propose_cancel: 카드(한도 바꾸기, 취소 시트)를 cards가 아직 만들지 않는다 (시안과 함께 나중).
 *   카드가 생기기 전에는 도구도 없다 (카드 문구를 도구나 LLM이 쓰지 않는다).
 */
export function buildAgentTools(deps: ToolDeps): AgentTool[] {
  return [getContextTool(deps), getLimitsTool(deps), listErrandsTool(deps), searchServicesTool(deps), getOfferTool(deps), askUserTool(), draftErrandTool(deps), draftCallTool(deps), draftSubscriptionTool(deps), draftListingTool(deps), draftWantTool(deps), peerAnswerTool(deps)];
}
