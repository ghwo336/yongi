import type { AskOption } from "@yongi/shared";
import { z } from "zod";
import { defineTool } from "./tool";

const DASHES = new RegExp("[" + String.fromCharCode(0x2014) + String.fromCharCode(0x2013) + "]", "g");
/** 줄표(긴, 짧은)는 쉼표로 끊는다 (CLAUDE.md 1): 모델 글이 카드 글자로 가기 전에 거른다. */
const clean = (text: string): string => text.replace(DASHES, ",").trim();

const OptionInput = z.union([z.string().min(1).max(40), z.object({ title: z.string().min(1).max(40), sub: z.string().min(1).max(60).optional() })]);

/**
 * 빠진 정보 묻기 (★ 카드 도구로 센다, DR-38 AskCard). 질문은 모델이 쓰는 용이 말로 나가고, `options`가 있으면 그 말풍선 아래 선택지 줄(`ask_card`)이 붙는다.
 * 줄을 누르면 그 줄의 이름이 내 말로 간다 (`send`): 심부름 id도, 확인 토큰도, 돈이 나가는 길도 없다 (선택은 글 한 줄이고, 결제는 그 뒤 확인 카드에서만).
 * 선택지는 최대 5개, 이름 40자 이하, 부제 60자 이하. 질문 글은 서버가 결과로 되돌려 주어 모델이 말을 안 했을 때의 대체 글이 된다.
 */
export function askUserTool() {
  return defineTool({
    name: "ask_user",
    description:
      "빠진 정보가 있어 더 진행할 수 없을 때, 사용자에게 물을 질문을 알린다. 질문은 한 가지만, 짧게. 고를 수 있는 선택지가 있으면 options에 넣는다 (이름, 있으면 짧은 부제). 선택지는 화면에 줄로 뜨니 말로 다시 늘어놓지 않는다. 이 도구를 부른 뒤에는 그 질문을 말로 하고 차례를 끝낸다.",
    input: z.object({ question: z.string().min(1).max(200), options: z.array(OptionInput).max(5).optional() }),
    emitsCard: true,
    run(args) {
      const options: AskOption[] = (args.options ?? []).flatMap((option, index) => {
        const title = clean(typeof option === "string" ? option : option.title);
        const sub = typeof option === "string" || option.sub === undefined ? undefined : clean(option.sub);
        if (title === "") return [];
        return [{ id: "o" + String(index), title, ...(sub === undefined || sub === "" ? {} : { sub }), button: { label: title, action: { do: "send" as const, text: title } } }];
      });
      return Promise.resolve({
        result: { ok: true, instruction: "이 질문을 용이 말투로 사용자에게 하고, 다른 도구는 부르지 말고 답을 기다린다. 선택지는 화면에 줄로 뜬다.", question: clean(args.question) },
        ...(options.length === 0 ? {} : { ask: { question: clean(args.question), options } }),
      });
    },
  });
}
