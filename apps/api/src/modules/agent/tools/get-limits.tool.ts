import { z } from "zod";
import { defineTool } from "./tool";
import type { LimitsReading, LimitsSource, ToolDeps } from "./tool";

/** 한도를 읽을 길이 아직 없을 때의 값. 숫자를 지어내지 않고 모른다고 한다. */
export const unknownLimits: LimitsSource = {
  read: (): Promise<LimitsReading> => Promise.resolve({ known: false, reason: "한도와 남은 몫을 읽는 길이 아직 연결되지 않았다" }),
};

/** 서비스별 켜짐, 남은 몫, 한 번에 쓸 돈. 서버가 읽은 사실만 돌려주고, 못 읽었으면 `known: false`다 (한도 값을 말하지 않는다). */
export function getLimitsTool(deps: ToolDeps) {
  return defineTool({
    name: "get_limits",
    description: "서비스별 켜짐 여부와 남은 한도, 한 번에 쓸 수 있는 돈을 알려 준다. 못 읽으면 모른다고 돌려주니, 그때는 한도 숫자를 말하지 않는다.",
    input: z.object({}),
    emitsCard: false,
    async run(_args, ctx) {
      try {
        const reading = await deps.limits.read(ctx.userId);
        return { result: reading };
      } catch {
        return { result: { known: false, reason: "한도를 읽다가 막혔다" } };
      }
    },
  });
}
