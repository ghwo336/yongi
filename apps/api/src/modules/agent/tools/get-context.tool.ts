import { z } from "zod";
import { defineTool } from "./tool";
import type { ToolDeps } from "./tool";
import { kstText } from "./format";
import { serviceNameOf } from "./service-names";

/** 지금 시각(KST), 용이 이름, 쓸 수 있는 서비스 목록. 동네는 사용자 정보에 아직 없어 모른다고 돌려준다 (지어내지 않는다). */
export function getContextTool(deps: ToolDeps) {
  return defineTool({
    name: "get_context",
    description: "지금 시각(한국 시간), 용이 이름, 쓸 수 있는 서비스 목록을 알려 준다. 날짜나 시간이 필요할 때 먼저 부른다.",
    input: z.object({}),
    emitsCard: false,
    async run(_args, ctx) {
      const user = await deps.users.get(ctx.userId);
      const services = deps.connectors
        .list()
        .filter((c) => c.kinds.length > 0)
        .map((c) => ({ serviceId: c.id, label: serviceNameOf(c.id), kinds: c.kinds, can: c.capabilities.filter((x) => x !== "dataSource") }));
      return {
        result: {
          nowKst: kstText(ctx.nowMs),
          yongiName: user.yongiName ?? null,
          area: { known: false, note: "사용자 동네는 아직 모른다. 필요하면 사용자에게 묻는다" },
          services,
        },
      };
    },
  });
}
