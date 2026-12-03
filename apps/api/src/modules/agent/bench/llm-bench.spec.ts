import { describe, expect, it } from "vitest";
import { RecordedLlmProvider } from "../llm/recorded-llm.provider";
import type { LlmChunk } from "../llm/llm-provider";
import { BENCH_CASES, formatBench, runBench } from "./llm-bench";
import { AGENT_TOOL_NAMES } from "../tools/tool-names";

// 벤치 러너만 녹화 응답으로 시험한다 (실제 모델 호출은 `pnpm llm:bench`, 사람이 손으로).
const done: LlmChunk = { type: "done" };
const call = (name: string): LlmChunk[] => [{ type: "tool_call", id: "t", name, input: {} }, done];

describe("llm:bench 러너", () => {
  it("사례의 기대 도구는 모두 허용 목록 안이거나 none", () => {
    for (const c of BENCH_CASES) expect(c.expect === "none" || (AGENT_TOOL_NAMES as readonly string[]).includes(c.expect), c.id).toBe(true);
  });

  it("첫 도구가 기대와 다르면 잘못 고름, 오류는 그 줄만 적고 이어 간다, 시간을 잰다", async () => {
    let t = 0;
    const llm = new RecordedLlmProvider([
      { when: "점심 시켜 줘", chunks: call("search_services") },
      { when: "오늘 며칠이야?", chunks: call("list_errands") },
      { when: "늘 먹던 거 시켜 줘", chunks: [{ type: "text", text: "네" }, done] },
    ]);
    const summary = await runBench(llm, [], {
      cases: BENCH_CASES.filter((c) => ["lunch", "today", "usual"].includes(c.id)),
      now: () => (t += 10),
    });
    expect(summary.rows.map((r) => [r.id, r.picked, r.ok])).toEqual([
      ["lunch", "search_services", true],
      ["usual", "none", false],
      ["today", "list_errands", false],
    ]);
    expect(summary.wrong).toBe(2);
    expect(summary.firstMsMedian).toBe(10);
    const none = await runBench(new RecordedLlmProvider([]), [], { cases: [BENCH_CASES[0]!] });
    expect(none.errors).toBe(1);
    expect(none.rows[0]?.error).toBeTruthy();
    expect(formatBench(summary)).toContain("잘못 고름 2건");
  });

  it("도구 없이 말만 하면 none 기대가 맞는다", async () => {
    const llm = new RecordedLlmProvider([{ when: /바로 보내 줘/, chunks: [{ type: "text", text: "그건 못 해용" }, done] }]);
    const summary = await runBench(llm, [], { cases: BENCH_CASES.filter((c) => c.id === "transfer") });
    expect(summary.rows[0]?.ok).toBe(true);
  });
});
