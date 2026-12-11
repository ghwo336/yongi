import { askUserTool } from "./ask-user.tool";
import { cancelSubscriptionCardTool } from "./cancel-subscription-card.tool";
import { marketTakedownCardTool } from "./market-takedown-card.tool";
import { draftCallTool } from "./draft-call.tool";
import { draftListingTool } from "./draft-listing.tool";
import { draftSubscriptionTool } from "./draft-subscription.tool";
import { draftWantTool } from "./draft-want.tool";
import { peerAnswerTool } from "./peer-answer.tool";
import { peerAskOwnerTool } from "./peer-ask-owner.tool";
import { peerAcceptTool, peerOfferTool, peerWalkAwayTool } from "./peer-haggle.tool";
import { draftErrandTool } from "./draft-errand.tool";
import { getContextTool } from "./get-context.tool";
import { getLimitsTool } from "./get-limits.tool";
import { getOfferTool } from "./get-offer.tool";
import { listErrandsTool } from "./list-errands.tool";
import { proposeWriteTool } from "./propose-write.tool";
import { readCalendarTool } from "./read-calendar.tool";
import { searchServicesTool } from "./search-services.tool";
import type { AgentTool, ToolDeps } from "./tool";

/**
 * 지금 등록하는 도구 열아홉 개 (agent-runtime.md "도구 허용 목록" 스물한 개 중, propose_write는 Y-33, peer_ask_owner는 2026-12-09, 흥정 셋 peer_offer, peer_accept, peer_walk_away는 Y-41).
 * 등록하지 않은 둘:
 * - propose_limit_change, propose_cancel: 카드(한도 바꾸기, 취소 시트)를 cards가 아직 만들지 않는다 (시안과 함께 나중).
 *   카드가 생기기 전에는 도구도 없다 (카드 문구를 도구나 LLM이 쓰지 않는다).
 */
export function buildAgentTools(deps: ToolDeps): AgentTool[] {
  return [getContextTool(deps), getLimitsTool(deps), listErrandsTool(deps), searchServicesTool(deps), getOfferTool(deps), readCalendarTool(deps), askUserTool(), draftErrandTool(deps), draftCallTool(deps), draftSubscriptionTool(deps), cancelSubscriptionCardTool(deps), draftListingTool(deps), draftWantTool(deps), marketTakedownCardTool(deps), peerAnswerTool(deps), peerAskOwnerTool(deps), peerOfferTool(deps), peerAcceptTool(deps), peerWalkAwayTool(deps), proposeWriteTool(deps)];
}
