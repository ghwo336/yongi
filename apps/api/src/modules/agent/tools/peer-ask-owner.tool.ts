import { z } from "zod";
import { PEER_HOLDING_LINE, PEER_STILL_CHECKING_LINE } from "../prompts/peer.ko";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 판매자 용이가 매물 정보로 답할 수 없는 질문을 판매자(사람)에게 묻는다. 용이끼리 차례(peer turn)에서만 쓸 수 있고 그 이야기(threadId) 하나에만 쓴다 (돈, 전화 없음).
 * 서버가 하는 일: 거래에 열린 물음이 없을 때만 열고(한 거래에 하나), 판매자에게 푸시(market_question)와 판매 심부름에 묶인 용이 물음 말풍선을 보내고,
 * 이야기에는 "확인해 볼게요" 줄을 차례를 열지 않고 적는다 (거르기를 거친다). 이미 열린 물음이 있으면 푸시도 말풍선도 더 만들지 않고 "아직 확인 중이에요"만 적는다.
 * 물을 사람이 없으면 (개발 데모 판매자) 묻지 않고 모른다고 하게 한다: 답을 지어내지 않는다.
 */
export function peerAskOwnerTool(deps: ToolDeps) {
  return defineTool({
    name: "peer_ask_owner",
    description: "매물 정보로 답할 수 없는 구매자 질문을 판매자(사람)에게 묻는다. 한 거래에 하나만 열린다. 이야기에는 확인해 보겠다는 줄이 알아서 적힌다. 가격, 연락처는 묻지 않는다.",
    input: z.object({ threadId: z.string().min(1).max(80), question: z.string().min(1).max(200) }),
    emitsCard: false,
    async run(args, ctx) {
      if (ctx.peer === undefined || ctx.peer.threadId !== args.threadId) {
        return { result: { error: "NOT_IN_PEER_TURN", message: "지금 이 이야기의 차례가 아니다" } };
      }
      const outcome = await deps.market.askOwner(ctx.peer.dealId, args.question);
      if (outcome === "unavailable") return { result: { ok: false, error: "OWNER_UNAVAILABLE", message: "지금은 판매자에게 물을 수 없다. peer_answer로 \"그건 확인하지 못했어요\"라고 답한다" } };
      // 확인 중 줄도 차례를 따로 열지 않는다: 흥정 차례가 끝날 때 구매자 차례가 한 번 열린다 (열린 물음이 흥정을 막지 않는다, Y-41). 판매자의 답이 전해지면 구매자 차례가 또 열린다
      const written = await deps.market.answer(ctx.peer.dealId, outcome === "asked" ? PEER_HOLDING_LINE : PEER_STILL_CHECKING_LINE, { turn: false });
      if (written.text !== "") ctx.peer.wrote = true;
      ctx.peer.asked = true;
      return { result: { ok: true, status: outcome === "asked" ? "asked" : "already_open" } };
    },
  });
}
