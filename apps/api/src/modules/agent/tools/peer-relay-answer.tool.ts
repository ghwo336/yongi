import { z } from "zod";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 판매자(사용자)가 자기 대화에서 한 답을 용이끼리 이야기로 잇는다. 사용자 말의 차례에서, 그 사용자에게 열린 물음이 있을 때만 도구 목록에 들어간다 (agent.service가 정한다).
 * 서버가 한 번 더 본다: 이 사용자가 판매자인 거래이고 물음이 열려 있어야 하며, 닫는 것과 적는 것은 market.relayOwnerAnswer 하나다
 * (peer_answer와 같은 거르기, 판매자 최저가가 글에 나오면 가림). 돈, 전화, 카드 없음. dealId와 questionId(물음이 열린 때)는 모델이 넘기지만 남의 거래거나 그 사이 물음이 바뀌었으면 아무것도 적지 않고 거절된다.
 */
export function peerRelayAnswerTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_relay_answer",
    description: "판매자인 사용자가 구매자 용이의 물음에 한 답을 이야기에 전한다. 물음이 열려 있는 거래에만 쓴다. 사용자가 한 말만 옮기고 가격 한계, 연락처는 넣지 않는다.",
    input: z.object({ dealId: z.string().min(1).max(80), questionId: z.string().min(1).max(40), text: z.string().min(1).max(300) }),
    emitsCard: false,
    async run(args, ctx) {
      // 사용자가 쓴 말이 없는 차례(용이끼리, 이어가기)에서는 판매자의 답이 있을 수 없다
      if (ctx.userTexts.every((t) => t.trim() === "")) return { result: { error: "NO_USER_ANSWER", message: "사용자의 답이 없다" } };
      const out = await deps.market.relayOwnerAnswer(ctx.userId, args.dealId, args.questionId, args.text);
      if (out.status === "none") return { result: { error: "NO_OPEN_QUESTION", message: "답할 물음이 없다" } };
      if (out.status !== "written") return { result: { error: "QUESTION_CHANGED", message: "그 사이 물음이 바뀌었다. 아무것도 전하지 않았다. 사용자에게 새 물음을 알리고 답을 다시 받는다" } };
      return { result: { ok: true, ...(out.filtered ? { note: "일부 말은 걸러서 가려졌다" } : {}) } };
    },
  });
}
