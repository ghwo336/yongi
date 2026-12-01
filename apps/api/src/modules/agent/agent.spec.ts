import { AppError } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import type { LlmChunk, LlmRequest } from "./llm/llm-provider";
import { RecordedLlmProvider } from "./llm/recorded-llm.provider";
import { AGENT_TOOL_NAMES, isAllowedTool } from "./tools/tool-names";

const request = (text: string): LlmRequest => ({ system: "s", messages: [{ role: "user", content: text }], tools: [] });
async function collect(it: AsyncIterable<LlmChunk>): Promise<LlmChunk[]> {
  const out: LlmChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

describe("도구 허용 목록 (agent-runtime.md 표의 사본과 자동 비교)", () => {
  // 시험이 가진 사본: 이 목록 밖 도구는 없다
  const EXPECTED = [
    "get_context",
    "get_limits",
    "list_errands",
    "search_services",
    "get_offer",
    "read_calendar",
    "ask_user",
    "draft_errand",
    "draft_call",
    "propose_limit_change",
    "propose_cancel",
  ];

  it("코드의 목록이 표와 정확히 같다 (순서와 개수 포함)", () => {
    expect([...AGENT_TOOL_NAMES]).toEqual(EXPECTED);
  });

  it("돈을 옮기거나 전화를 직접 거는 도구 이름은 없다", () => {
    const forbidden = /(transfer|send|pay|withdraw|dial|hangup|unpause|set_limit|enable|shell|fetch|file)/;
    for (const name of AGENT_TOOL_NAMES) expect(name, name).not.toMatch(forbidden);
  });

  it("목록 밖 이름은 허용되지 않는다", () => {
    expect(isAllowedTool("draft_errand")).toBe(true);
    for (const name of ["pay", "send_money", "dial_phone", "transfer", "set_limit", "draft_listing", ""]) expect(isAllowedTool(name), name).toBe(false);
  });
});

describe("RecordedLlmProvider (녹화 응답)", () => {
  const provider = new RecordedLlmProvider([
    { when: "점심 시켜 줘", chunks: [{ type: "text", text: "찾아볼게용" }, { type: "tool_call", id: "t1", name: "search_services", input: { kind: "order" } }, { type: "done" }] },
    { when: /^늘 먹던/, chunks: [{ type: "text", text: "네" }, { type: "done" }] },
  ]);

  it("마지막 사용자 말에 맞는 녹화를 조각 순서 그대로 흘려 준다 (같은 입력은 늘 같다)", async () => {
    const a = await collect(provider.stream(request("점심 시켜 줘")));
    const b = await collect(provider.stream(request("점심 시켜 줘")));
    expect(a).toEqual(b);
    expect(a.map((c) => c.type)).toEqual(["text", "tool_call", "done"]);
    expect(await collect(provider.stream(request("늘 먹던 걸로")))).toEqual([{ type: "text", text: "네" }, { type: "done" }]);
  });

  it("앞선 대화가 있어도 마지막 사용자 말로 고른다", async () => {
    const chunks = await collect(
      provider.stream({
        system: "s",
        tools: [],
        messages: [
          { role: "user", content: "점심 시켜 줘" },
          { role: "assistant", content: "찾아볼게용" },
          { role: "user", content: "늘 먹던 걸로" },
        ],
      }),
    );
    expect(chunks[0]).toEqual({ type: "text", text: "네" });
  });

  it("맞는 녹화가 없으면 지어내지 않고 던진다", async () => {
    await expect(collect(provider.stream(request("모르는 말")))).rejects.toBeInstanceOf(AppError);
    await expect(collect(new RecordedLlmProvider().stream(request("아무 말")))).rejects.toMatchObject({ code: "INTERNAL" });
  });
});
