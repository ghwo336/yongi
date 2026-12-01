import { z } from "zod";
import { defineTool } from "./tool";

/**
 * 빠진 정보 묻기 (★ 카드 도구로 센다). 묻는 글은 모델이 쓰는 용이 말로 나가고 별도 카드는 없다:
 * 선택지 카드는 시안 보드가 없어 만들지 않았다 (design-requests.md에 요청). 심부름 `needs_info`로 옮기는 일도 아직 없다 (물을 때는 심부름이 없다).
 */
export function askUserTool() {
  return defineTool({
    name: "ask_user",
    description: "빠진 정보가 있어 더 진행할 수 없을 때, 사용자에게 물을 질문을 알린다. 질문은 한 가지만, 짧게. 이 도구를 부른 뒤에는 그 질문을 말로 하고 차례를 끝낸다.",
    input: z.object({ question: z.string().min(1).max(200), options: z.array(z.string().min(1).max(40)).max(5).optional() }),
    emitsCard: true,
    run(args) {
      return Promise.resolve({ result: { ok: true, instruction: "이 질문을 용이 말투로 사용자에게 하고, 다른 도구는 부르지 말고 답을 기다린다.", question: args.question } });
    },
  });
}
