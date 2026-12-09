import { idleMarket } from "../../../test/agent-market";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../../test/config";
import { AgentService } from "./agent.service";
import type { AgentTurnEvent } from "./agent.service";
import { OpenAiLlmProvider } from "./llm/openai-llm.provider";
import { AgentToolRegistry } from "./tools/registry";
import { buildAgentTools } from "./tools/index";
import { unknownLimits } from "./tools/get-limits.tool";

type Body = { model: string; tools?: unknown[]; parallel_tool_calls?: boolean; messages: { role: string; content: unknown; tool_calls?: { id: string; type: string; function: { name: string; arguments: string } }[]; tool_call_id?: string }[] };

const sse = (lines: string[]): Response =>
  new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode(lines.join("\n") + "\n")); c.close(); } }), { status: 200, headers: { "content-type": "text/event-stream" } });
const toolCall = (index: number, id: string, name: string, args: string): string => "data: " + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }] });
const textDelta = (text: string): string => "data: " + JSON.stringify({ choices: [{ delta: { content: text } }] });

/**
 * 벤치 같은 녹화 장면 (네트워크 없음): 모델이 도구를 계속 부르다가 상한에서 도구 없이 불린다.
 * OpenAI에 가는 요청 본문이 형식에 맞는지 본다: 도구 호출 줄마다 결과 줄이 호출 id 그대로 뒤따르고, 도구가 없는 요청에도 앞선 tool_calls 기록이 올바르게 실린다.
 */
describe("OpenAI 요청 모양 (도구 호출 기록이 있는 대화, 뒤 요청은 도구 없음)", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("도구 호출과 결과 줄이 짝이 맞고, 상한 뒤 요청에는 tools와 parallel_tool_calls가 없다", async () => {
    const bodies: Body[] = [];
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Body;
      bodies.push(body);
      if (body.tools === undefined) return sse([textDelta("여기까지 알아냈어용"), "data: [DONE]"]);
      // 한 번에 둘을 부른다 (id는 요청마다 새로)
      const n = bodies.length;
      return sse([toolCall(0, "call_" + n + "a", "get_context", "{}"), toolCall(1, "call_" + n + "b", "get_limits", ""), "data: " + JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }] }), "data: [DONE]"]);
    }) as typeof fetch;
    const llm = new OpenAiLlmProvider({ apiKey: "test-key-not-real", model: "test-model", reasoningEffort: "none", maxOutputTokens: 100, fetch: fetchImpl });

    const registry = new AgentToolRegistry();
    const users = { get: async () => ({ yongiName: "꽃순이", species: "flower", serverPaused: false }) };
    const forbid = new Proxy({}, { get: () => { throw new Error("닿으면 안 된다"); } }) as never;
    for (const tool of buildAgentTools({ connectors: { list: () => [] } as never, calendar: forbid, errands: forbid, errandActions: forbid, calls: forbid, market: forbid, chatPhotos: {} as never, subscriptions: forbid, writes: forbid, cards: forbid, users: users as never, clock: { nowMs: () => 0 }, limits: unknownLimits, cardCooldownMs: 30_000 })) {
      if (tool.name === "get_context" || tool.name === "get_limits") registry.register(tool);
    }
    const agent = new AgentService(forbid, forbid, forbid, forbid, users as never, forbid, idleMarket(), forbid, forbid, { nowMs: () => 0 }, testConfig({ agent: { cardCooldownSec: 30, maxToolCalls: 4 } }), registry, llm, new EventEmitter2());
    // 앞선 차례의 도구 기록은 chat이 글만 넘기므로 history에는 글뿐이다
    const events: AgentTurnEvent[] = [];
    for await (const e of agent.runTurn("u", { kind: "user_message", text: "계속 찾아" }, [{ role: "user", content: "앞 말" }, { role: "assistant", content: "앞 답" }])) events.push(e);

    // 도구 4번(둘씩 두 라운드) 뒤 도구 없는 요청: 모두 3번의 요청
    expect(bodies).toHaveLength(3);
    expect(bodies[0]?.tools).toHaveLength(2);
    expect(bodies[0]?.parallel_tool_calls).toBe(false);
    expect(bodies[2]?.tools).toBeUndefined();
    expect(bodies[2]?.parallel_tool_calls).toBeUndefined();
    for (const body of bodies) {
      const ids = new Set<string>();
      for (let i = 0; i < body.messages.length; i += 1) {
        const m = body.messages[i];
        if (m?.role !== "assistant" || m.tool_calls === undefined) continue;
        expect(m.content === null || typeof m.content === "string").toBe(true);
        for (const c of m.tool_calls) {
          expect(c.type).toBe("function");
          expect(() => JSON.parse(c.function.arguments)).not.toThrow();
          expect(ids.has(c.id)).toBe(false);
          ids.add(c.id);
        }
        // 호출마다 결과 줄이 같은 순서로 바로 뒤따른다
        const results = body.messages.slice(i + 1, i + 1 + m.tool_calls.length);
        expect(results.map((r) => r.role)).toEqual(m.tool_calls.map(() => "tool"));
        expect(results.map((r) => r.tool_call_id)).toEqual(m.tool_calls.map((c) => c.id));
        expect(results.every((r) => typeof r.content === "string" && r.content !== "")).toBe(true);
      }
      expect(ids.size).toBe(body.messages.filter((x) => x.role === "tool").length);
    }
    expect(bodies[2]?.messages.filter((m) => m.role === "assistant" && m.tool_calls !== undefined)).toHaveLength(2);
    // 깨진 인자(get_limits의 빈 인자는 {}로 읽힌다)와 끝 글
    expect(events.map((e) => (e.type === "token" ? e.text : "")).join("")).toContain("여기까지 알아냈어용");
  });
});
