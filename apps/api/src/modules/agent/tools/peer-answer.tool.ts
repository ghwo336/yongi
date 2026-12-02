import { z } from "zod";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 판매자 용이로 상대(구매자) 용이의 질문에 답한다. 용이끼리 차례(peer turn)에서만 쓸 수 있고 그 이야기(threadId) 하나에만 쓴다.
 * 말은 peer 모듈의 거르기를 거쳐서만 적힌다 (전화번호, 링크, 계좌, 따로 연락 같은 말은 가려진다). 한계 가격은 이 길에 없다 (판매자 용이의 입력에 없다).
 */
export function peerAnswerTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_answer",
    description: "구매자 용이의 질문에 판매자 용이로 짧게 답한다. 매물 정보 안에서만 답하고, 모르면 모른다고 한다. 가격 얘기, 연락처, 링크는 말하지 않는다.",
    input: z.object({ threadId: z.string().min(1).max(80), text: z.string().min(1).max(300) }),
    emitsCard: false,
    async run(args, ctx) {
      if (ctx.peer === undefined || ctx.peer.threadId !== args.threadId) {
        return { result: { error: "NOT_IN_PEER_TURN", message: "지금 이 이야기의 차례가 아니다" } };
      }
      const written = await deps.market.answer(ctx.peer.dealId, args.text);
      return { result: { ok: true, ...(written.filtered ? { note: "일부 말은 걸러서 가려졌다" } : {}) } };
    },
  });
}
