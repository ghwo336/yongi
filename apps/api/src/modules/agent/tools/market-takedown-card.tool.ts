import { z } from "zod";
import { defineTool, refString } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 중고 매물 내리기, 구하기 그만두기 확인 카드 (DR-112, 카드만). 이 도구는 아무것도 내리지 않는다: 카드를 띄울 뿐이고, 내리기는 사용자가 카드의
 * "내려 줘"를 누른 뒤에만 앱이 사용자 세션으로 한다 (매물 관리 화면의 내리기와 같은 길, 돈은 움직이지 않는다). 사용자 말의 차례에만 있다 (용이끼리 차례에는 없다).
 * 심부름 id는 모델이 정하지 못한다: 지금 사용자의 열린 매물, 구하기 중 하나여야 하고, 하나뿐이면 생략할 수 있다.
 * 성사 제안 뒤의 거래는 못 내린다 (LOCKED). 돈을 맡기기 전이면 안 팔래, 안 살래나 확인 기한으로 끝난다고, 맡긴 뒤면 판매자에게 "못 만났어", 구매자에게 "못 받았어"를 알려 준다.
 */
export function marketTakedownCardTool(deps: ToolDeps) {
  return defineTool({
    name: "market_takedown_card",
    description:
      "중고 매물 내리기 또는 구하기 그만두기 확인 카드를 띄운다. 내리는 것은 사용자가 카드에서 누른 뒤에만 일어난다. 열린 매물이나 구하기가 여러 개면 errandId를 주고, 하나뿐이면 생략한다. 후보는 이 도구가 돌려준다.",
    input: z.object({ errandId: refString.optional() }),
    emitsCard: true,
    async run(args, ctx) {
      const out = await deps.market.takedownCard(ctx.userId, args.errandId);
      if ("card" in out) {
        return { result: { ok: true, title: out.title, message: "내리기 확인 카드를 띄웠다. 내리는 것은 사용자가 카드에서 누른 뒤에만 일어난다. 카드 위 말이 이미 묻고 있으니 더 말하지 않는다." }, card: out.card };
      }
      if (out.error === "NONE") return { result: { error: "NONE", message: "내릴 매물이나 구하기가 없다. 사용자에게 알린다" } };
      if (out.error === "CHOOSE_ONE") return { result: { error: "CHOOSE_ONE", message: "어느 것을 내릴지 사용자에게 묻는다", candidates: out.candidates ?? [] } };
      if (out.phase === "closed") return { result: { error: "LOCKED", message: "이 거래는 이미 끝나서 내릴 것이 없다. 사용자에게 알린다" } };
      if (out.phase === "agreed") {
        // 돈을 맡기기 전 (성사 제안과 결제 사이): 못 만났어, 못 받았어 길이 아니다
        const ends =
          out.myTurn === true
            ? out.side === "seller"
              ? "확인 카드의 \"안 팔래\"를 누르면 거래가 끝나고, 그 뒤 매물을 내릴 수 있다고 알려 준다"
              : "결제 확인 카드의 \"안 살래\"를 누르면 거래가 끝나고, 그 뒤 구하기를 그만둘 수 있다고 알려 준다"
            : out.side === "seller"
              ? "구매자가 \"안 살래\"를 누르거나 확인 기한(2시간)이 지나면 거래가 끝나고, 그 뒤 매물을 내릴 수 있다고 알려 준다"
              : "판매자가 \"안 팔래\"를 누르거나 확인 기한(2시간)이 지나면 거래가 끝나고, 그 뒤 구하기를 그만둘 수 있다고 알려 준다";
        return { result: { error: "LOCKED", message: "성사 제안이 오가는 중이라 지금은 내릴 수 없다. 돈은 아직 맡겨지지 않았다. " + ends } };
      }
      if (out.phase === "handed") {
        const wait = out.side === "seller" ? "이미 건넨 거래라 내릴 수 없다. 구매자가 받았어를 누르거나 3일 뒤 정산되기를 기다리면 된다고 알려 준다" : "이미 받은 거래라 내릴 수 없다. 정산되면 거래가 끝난다고 알려 준다";
        return { result: { error: "LOCKED", message: wait } };
      }
      if (out.phase === "checking") return { result: { error: "LOCKED", message: "운영자가 확인(판정)하는 중이라 내릴 수 없다. 결과를 기다리면 알림이 간다고 알려 준다" } };
      const how =
        out.side === "buyer"
          ? "물건을 못 받았으면 진행 카드의 \"못 받았어\"를 누르면 된다고 알려 준다"
          : "구매자를 못 만났으면 진행 카드의 \"못 만났어\"를 누르면 된다고 알려 준다";
      return { result: { error: "LOCKED", message: "돈이 맡겨진 거래라 내릴 수 없다. " + how } };
    },
  });
}
