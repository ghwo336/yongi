import { describe, expect, it } from "vitest";
import { askUserTool } from "./ask-user.tool";

const ctx = { userId: "u1", nowMs: 0, userTexts: [] as string[] };
const DASH = String.fromCharCode(0x2014);

describe("ask_user (DR-38, 선택지는 글 한 줄뿐)", () => {
  it("선택지가 없으면 말로만 묻는다 (줄 없음)", async () => {
    const out = await askUserTool().run({ question: "몇 시가 좋아용?" }, ctx);
    expect(out.ask).toBeUndefined();
    expect(out.card).toBeUndefined();
  });

  it("선택지: 이름과 부제, 누르면 이름을 내 말로 보낸다 (send)", async () => {
    const out = await askUserTool().run({ question: "어디가 좋아용?", options: [{ title: "강남 화로", sub: "강남역 3번 출구 2분" }, "역삼 숯불가"] }, ctx);
    expect(out.ask?.question).toBe("어디가 좋아용?");
    expect(out.ask?.options).toEqual([
      { id: "o0", title: "강남 화로", sub: "강남역 3번 출구 2분", button: { label: "강남 화로", action: { do: "send", text: "강남 화로" } } },
      { id: "o1", title: "역삼 숯불가", button: { label: "역삼 숯불가", action: { do: "send", text: "역삼 숯불가" } } },
    ]);
  });

  it("보내는 글은 이름뿐이고 심부름도 확인 토큰도 돈이 나가는 동작도 없다", async () => {
    const out = await askUserTool().run({ question: "q", options: ["a", "b"] }, ctx);
    for (const option of out.ask?.options ?? []) {
      expect(option.button.action.do).toBe("send");
      expect(JSON.stringify(option)).not.toMatch(/consentToken|errandId/);
    }
  });

  it("줄표는 쉼표로 거른다 (CLAUDE.md 1)", async () => {
    const out = await askUserTool().run({ question: "어디" + DASH + "가 좋아용?", options: ["A " + DASH + " 점", { title: "B", sub: "x" + DASH + "y" }] }, ctx);
    expect(JSON.stringify(out)).not.toContain(DASH);
    expect(out.ask?.options[0]?.title).toBe("A , 점");
  });

  it("5개를 넘기면 입력 검사가 거절한다", () => {
    const tool = askUserTool();
    expect(tool.input.safeParse({ question: "q", options: ["1", "2", "3", "4", "5", "6"] }).success).toBe(false);
    expect(tool.input.safeParse({ question: "q", options: ["1", "2", "3", "4", "5"] }).success).toBe(true);
    expect(tool.input.safeParse({ question: "q", options: [""] }).success).toBe(false);
  });
});
