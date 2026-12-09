import { z } from "zod";
import { PEER_HOLDING_LINE, PEER_STILL_CHECKING_LINE, PEER_UNKNOWN_LINE } from "../prompts/peer.ko";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 판매자 용이로 상대(구매자) 용이의 질문에 답한다. 용이끼리 차례(peer turn)에서만 쓸 수 있고 그 이야기(threadId) 하나에만 쓴다.
 * 모델이 "판매자에게 확인해 볼게요"처럼 말만 하고 peer_ask_owner를 안 부르는 일을 막는다: 그런 말이면 서버가 구매자의 마지막 질문으로 판매자에게 묻는다 (이미 열린 물음이 있으면 그대로 적고,
 * 물을 사람이 없으면 모른다고 바꿔 적는다: 지키지 못할 약속을 이야기에 남기지 않는다).
 * 말은 peer 모듈의 거르기를 거쳐서만 적힌다 (전화번호, 링크, 계좌, 따로 연락 같은 말은 가려진다). 한계 가격은 이 길에 없다 (판매자 용이의 입력에 없다).
 */
/** 판매자에게 확인해 보겠다는 약속의 말 ("판매자에게 확인해 볼게요", "주인께 물어볼게요"). "판매자가 확인한 바로는 정품이에요" 같은 답은 아니다 (앞으로 할 일을 말하는 꼴만) */
const PROMISES_TO_CHECK = /(판매자|주인|올린\s*분)[^.!?]{0,12}(확인|물어|여쭤)[^.!?]{0,6}(볼게|보겠|볼께|드릴게|보고\s*(알려|말씀))/;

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
      let text = args.text;
      let turn = true;
      if (PROMISES_TO_CHECK.test(text)) {
        // 이 차례에 이미 묻고 확인 중 줄을 적었다 (peer_ask_owner): 같은 약속을 또 적지 않는다
        if (ctx.peer.asked === true) return { result: { ok: true, note: "이미 판매자에게 물었다" } };
        const lines = (await deps.market.getDeal(ctx.userId, ctx.peer.dealId)).lines;
        const question = lines.filter((l) => l.from === "theirs").at(-1)?.text;
        if (question !== undefined) {
          const outcome = await deps.market.askOwner(ctx.peer.dealId, question);
          if (outcome === "unavailable") text = PEER_UNKNOWN_LINE;
          else {
            text = outcome === "asked" ? PEER_HOLDING_LINE : PEER_STILL_CHECKING_LINE;
            turn = false; // 확인 중 줄은 구매자 차례를 열지 않는다
            ctx.peer.asked = true;
          }
        }
      }
      // 이미 확인 중이라는 줄도 구매자 차례를 열지 않는다 (질문 세 번 한도를 쓰지 않는다)
      if (text.includes(PEER_STILL_CHECKING_LINE)) turn = false;
      const written = turn ? await deps.market.answer(ctx.peer.dealId, text) : await deps.market.answer(ctx.peer.dealId, text, { turn: false });
      return { result: { ok: true, ...(written.filtered ? { note: "일부 말은 걸러서 가려졌다" } : {}) } };
    },
  });
}
