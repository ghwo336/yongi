import { formatWon, wonToAokrw } from "@yongi/shared";
import { z } from "zod";
import type { HaggleAction } from "../../market/market.service";
import { defineTool } from "./tool";
import type { ToolContext, ToolDeps, ToolOutput } from "./tool";

/**
 * 용이끼리 흥정 도구 셋 (Y-41): peer_offer(값 부르기), peer_accept(상대의 마지막 값 받아들이기), peer_walk_away(그만두기).
 * 용이끼리 차례(peer turn)에서만, 그 이야기(threadId) 하나에만 쓴다. 사용자 말의 차례에는 주지 않는다 (agent.service PEER_ONLY_TOOLS).
 * 이 도구들은 돈을 옮기지 않고, 전화를 걸지 않고, 결제 카드를 내지 않는다 (CLAUDE.md 3): 서버 규칙으로 검사만 하고 차례 상태에 남긴다.
 * 적기(값 저장, 이야기 줄)와 그 뒤(받아들이면 지금까지의 성사 제안 길, 그만두면 "가격이 안 맞았어요")는 차례가 끝날 때 market.commitHaggle이 한다.
 * 한계 가격 검사는 서버가 한다 (판매자 최저가 이상 공개 가격 이하, 구매자 최고가 이하): 거절 글은 그 쪽이 이미 아는 것만 말한다.
 */
const WON = z.string().regex(/^[0-9]{1,9}$/);
const THREAD = z.string().min(1).max(80);
const MESSAGE = z.string().min(1).max(200);

async function record(deps: ToolDeps, ctx: ToolContext, threadId: string, action: HaggleAction): Promise<ToolOutput> {
  const peer = ctx.peer;
  if (peer === undefined || peer.threadId !== threadId) return { result: { error: "NOT_IN_PEER_TURN", message: "지금 이 이야기의 차례가 아니다" } };
  // 한 차례에 값 행동은 하나 (같은 부름이 두 번 와도 두 번 적히지 않는다)
  if (peer.action !== undefined) return { result: { error: "ALREADY_ACTED", message: "이번 차례에 이미 값을 냈다. 더 부르지 않고 차례를 마친다" } };
  const check = await deps.market.checkHaggle(peer.dealId, peer.side, action);
  if (!check.ok) return { result: { error: check.error, message: check.message } };
  peer.action = action;
  if (action.kind === "offer" && check.settlesAt !== undefined) return { result: { ok: true, settled: true, note: "상대가 부른 값과 엇갈려서 상대가 부른 " + formatWon(check.settlesAt) + "에 받아들인 것으로 적는다. 차례를 마친다" } };
  return { result: { ok: true, note: action.kind === "walk" ? "그만두는 것으로 적는다. 차례를 마친다" : action.kind === "accept" ? "상대가 부른 값을 받아들이는 것으로 적는다. 차례를 마친다" : "값을 불렀다. 상대 차례를 기다린다" } };
}

export function peerOfferTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_offer",
    description: "중고 흥정에서 값을 부른다 (원 단위 숫자 글자). 판매자는 최저가 이상 공개 가격 이하, 구매자는 최고가 이하로만 부를 수 있다 (서버가 확인한다). message는 함께 할 짧은 말. 한 차례에 값 도구는 하나.",
    input: z.object({ threadId: THREAD, priceWon: WON.describe("부를 값(원), 숫자만 글자로"), message: MESSAGE }),
    emitsCard: false,
    async run(args, ctx) {
      return await record(deps, ctx, args.threadId, { kind: "offer", priceAokrw: wonToAokrw(BigInt(args.priceWon)), message: args.message });
    },
  });
}

export function peerAcceptTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_accept",
    description: "상대 용이가 마지막으로 부른 값을 받아들인다. 그 값이 성사가가 된다 (그 뒤 판매자 확인과 구매자 결제는 사람이 카드에서 한다). 상대가 값을 부른 적이 없으면 쓸 수 없다.",
    input: z.object({ threadId: THREAD, message: MESSAGE }),
    emitsCard: false,
    async run(args, ctx) {
      return await record(deps, ctx, args.threadId, { kind: "accept", message: args.message });
    },
  });
}

export function peerWalkAwayTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_walk_away",
    description: "값이 맞지 않아 이번 흥정을 그만둔다. 거래는 가격이 안 맞은 것으로 접힌다. message는 짧은 마무리 말.",
    input: z.object({ threadId: THREAD, message: MESSAGE }),
    emitsCard: false,
    async run(args, ctx) {
      return await record(deps, ctx, args.threadId, { kind: "walk", message: args.message });
    },
  });
}
