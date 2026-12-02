import { AppError, wonToAokrw } from "@yongi/shared";
import { z } from "zod";
import { limitFromUserTexts, recentLimitTexts } from "./limit-price";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";

const oneLine = (text: string, max: number): string => text.replace(/[\r\n\t<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * 중고 구하기 초안 카드 (★, WantDraft). 사용자가 "걸어 둬"를 눌러야 구하기가 열린다. 최고가는 입력에 없고 사용자가 쓴 말에서 서버가 읽는다 (draft_listing과 같다).
 */
export function draftWantTool(deps: ToolDeps) {
  return defineTool({
    name: "draft_want",
    description: "중고 구하기 초안 카드를 띄운다. 사용자가 카드에서 걸어 둬를 눌러야 구하기가 열린다. 찾는 것(title), 조건(body), 동네(area)만 넘기고 최고가는 넘기지 않는다(사용자가 쓴 말에서 서버가 읽는다).",
    input: z.object({
      title: z.string().min(1).max(60),
      body: z.string().max(300).optional(),
      area: z.string().min(1).max(40),
      slots: z.array(z.string().min(1).max(40)).max(5).optional(),
    }),
    emitsCard: true,
    async run(args, ctx) {
      if ((await deps.users.get(ctx.userId)).serverPaused) return { result: { error: "PAUSED", message: "지금 용이가 멈춰 있어서 카드를 만들 수 없다. 사용자에게 멈춤 상태를 알린다" } };
      const ceilingWon = limitFromUserTexts(recentLimitTexts(ctx.userTexts), "ceiling");
      if (ceilingWon === undefined) return { result: { error: "NEEDS_LIMIT", message: "최고가를 사용자가 아직 말하지 않았다. 얼마까지 살 수 있는지 사용자에게 묻는다 (네가 정하지 않는다)" } };
      const errand = await deps.errands.create({ userId: ctx.userId, kind: "buy", source: "server" });
      try {
        await deps.market.createWantDraft(ctx.userId, errand.id, {
          summary: oneLine(args.title, 60),
          conditions: args.body === undefined || args.body.trim() === "" ? [] : [oneLine(args.body, 300)],
          ceilingAokrw: wonToAokrw(ceilingWon),
          area: oneLine(args.area, 40),
          category: "",
        });
      } catch (e) {
        await deps.errands.applyEvent(errand.id, { type: "declined", source: "server" }).catch(() => undefined);
        if (e instanceof AppError) return { result: { error: e.code, message: e.message } };
        throw e;
      }
      await deps.errands.applyEvent(errand.id, { type: "card_issued", source: "server" });
      const card = await deps.market.draftCard(errand.id);
      return { result: { ok: true, errandId: errand.id, status: "awaiting_confirm", message: "구하기 초안 카드를 띄웠다. 사용자가 걸어 둬를 눌러야 구하기가 열린다. 최고가는 말하지 않는다. 카드가 떴다고 한 줄로 알린다." }, card };
    },
  });
}
