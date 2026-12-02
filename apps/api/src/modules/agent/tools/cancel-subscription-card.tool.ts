import { z } from "zod";
import { defineTool, refString } from "./tool";
import type { ToolDeps } from "./tool";

/**
 * 구독 그만두기 확인 카드 (★, 카드만). 이 도구는 아무것도 그만두지 않는다: 카드를 띄울 뿐이고, 그만두기는 사용자가 카드 버튼을 눌러
 * 확인 토큰을 낸 뒤에만 서버가 한다 (CLAUDE.md 3). 구독 id는 모델이 정하지 못한다: 지금 사용자의 구독 중 하나여야 하고, 구독이 하나뿐이면 생략할 수 있다.
 */
export function cancelSubscriptionCardTool(deps: ToolDeps) {
  return defineTool({
    name: "cancel_subscription_card",
    description: "정기 결제(구독) 그만두기 확인 카드를 띄운다. 그만두는 것은 사용자가 카드에서 누른 뒤에만 일어난다. 구독이 여러 개면 subscriptionId를 주고, 하나뿐이면 생략한다. 후보는 이 도구가 돌려준다.",
    input: z.object({ subscriptionId: refString.optional() }),
    emitsCard: true,
    async run(args, ctx) {
      const active = (await deps.subscriptions.list(ctx.userId)).filter((s) => s.status !== "ended");
      if (active.length === 0) return { result: { error: "NO_SUBSCRIPTION", message: "그만둘 구독이 없다. 사용자에게 알린다" } };
      const pick = args.subscriptionId === undefined ? (active.length === 1 ? active[0] : undefined) : active.find((s) => s.id === args.subscriptionId);
      if (pick === undefined) {
        return { result: { error: "CHOOSE_ONE", message: "어느 구독인지 사용자에게 묻는다", candidates: active.map((s) => ({ id: s.id, label: s.label })) } };
      }
      const { card } = await deps.subscriptions.cancelPrepare(ctx.userId, pick.id);
      return { result: { ok: true, label: pick.label, message: "그만두기 확인 카드를 띄웠다. 그만두는 것은 사용자가 카드에서 누른 뒤에만 일어난다. 카드가 떴다고 한 줄로 알린다." }, card };
    },
  });
}
