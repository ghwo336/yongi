import { AppError } from "@yongi/shared";
import { z } from "zod";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 판매자(사용자)가 자기 대화에서 한 답을 용이끼리 이야기로 잇는다. 사용자 말의 차례에서, 그 사용자에게 열린 물음이 있을 때만 도구 목록에 들어간다 (agent.service가 정한다).
 * 서버가 한 번 더 본다: 이 사용자가 판매자인 거래이고 물음이 열려 있어야 하며, 닫는 것과 적는 것은 market.relayOwnerAnswer 하나다
 * (peer_answer와 같은 거르기, 판매자 최저가가 글에 나오면 가림). 돈, 전화, 카드 없음. dealId는 모델이 넘기지만 남의 거래면 거절된다.
 */
export function peerRelayAnswerTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_relay_answer",
    description: "판매자인 사용자가 구매자 용이의 물음에 한 답을 이야기에 전한다. 물음이 열려 있는 거래에만 쓴다. 사용자가 한 말만 옮기고 가격 한계, 연락처는 넣지 않는다.",
    input: z.object({ dealId: z.string().min(1).max(80), text: z.string().min(1).max(300) }),
    emitsCard: false,
    async run(args, ctx) {
      try {
        const written = await deps.market.relayOwnerAnswer(ctx.userId, args.dealId, args.text);
        return { result: { ok: true, ...(written.filtered ? { note: "일부 말은 걸러서 가려졌다" } : {}) } };
      } catch (error) {
        if (error instanceof AppError && error.code === "NOT_FOUND") return { result: { error: "NO_OPEN_QUESTION", message: "답할 물음이 없다" } };
        throw error;
      }
    },
  });
}
