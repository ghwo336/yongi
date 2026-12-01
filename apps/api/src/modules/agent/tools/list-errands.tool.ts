import { ErrandStatus, formatWon, formatDayLabel } from "@yongi/shared";
import { z } from "zod";
import { StoredQuoteSchema } from "../../cards/errand-record";
import { defineTool, wrapData } from "./tool";
import type { ToolDeps } from "./tool";

const DAY_MS = 24 * 60 * 60 * 1000;
const LIST_LIMIT = 20;

/** 최근, 진행 중 심부름 (내 것만: userId는 서버가 넣는다). 제목은 연결이 준 글이라 감싼다. */
export function listErrandsTool(deps: ToolDeps) {
  return defineTool({
    name: "list_errands",
    description: "최근 심부름 목록을 알려 준다. status로 거르거나 days로 며칠 안만 볼 수 있다.",
    input: z.object({ status: ErrandStatus.optional(), days: z.number().int().min(1).max(90).optional() }),
    emitsCard: false,
    async run(args, ctx) {
      const { errands } = await deps.errands.list(ctx.userId, { tab: "all", limit: LIST_LIMIT });
      const since = args.days === undefined ? 0 : ctx.nowMs - args.days * DAY_MS;
      const rows = errands
        .filter((e) => (args.status === undefined || e.status === args.status) && e.createdAtMs >= since)
        .map((e) => {
          const quote = StoredQuoteSchema.safeParse(e.quote);
          return {
            errandId: e.id,
            kind: e.kind,
            status: e.status,
            day: formatDayLabel(e.createdAtMs, ctx.nowMs),
            ...(e.amountAokrw === null ? {} : { amount: formatWon(e.amountAokrw) }),
            ...(quote.success && e.serviceId !== null ? { title: wrapData({ source: e.serviceId, text: quote.data.title }) } : {}),
          };
        });
      return { result: { count: rows.length, errands: rows } };
    },
  });
}
