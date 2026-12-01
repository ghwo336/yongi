import { describe, expect, it } from "vitest";
import type { LlmChunk, LlmRequest } from "./llm-provider";
import { OpenAiLlmProvider } from "./openai-llm.provider";

// 시험용 가짜 키와 모델 이름 (진짜 아님, 네트워크 없음)
const KEY = "test-key-not-real";
const MODEL = "test-model";
const request: LlmRequest = { system: "시스템", messages: [{ role: "user", content: "안녕" }], tools: [] };

const sseBody = (lines: string[]): Response =>
  new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode(lines.join("\n") + "\n")); c.close(); } }), { status: 200, headers: { "content-type": "text/event-stream" } });
const delta = (content: string): string => "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n";

async function collect(it: AsyncIterable<LlmChunk>): Promise<LlmChunk[]> {
  const out: LlmChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

function provider(fetchImpl: typeof fetch, extra: { timeoutMs?: number; reasoningEffort?: "none" | "low" | "medium" | "high" } = {}): OpenAiLlmProvider {
  return new OpenAiLlmProvider({ apiKey: KEY, model: MODEL, reasoningEffort: "low", maxOutputTokens: 123, fetch: fetchImpl, ...extra });
}

describe("OpenAiLlmProvider (가짜 fetch)", () => {
  it("요청: 설정한 모델, 스트리밍, 시스템과 대화 글, 키는 헤더에만, 도구 없음", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const p = provider(async (url, init) => {
      seen = { url: String(url), init: init ?? {} };
      return sseBody(["data: [DONE]"]);
    });
    await collect(p.stream(request));
    expect(seen?.url).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(String(seen?.init.body));
    expect(body).toEqual({ model: MODEL, reasoning_effort: "low", max_completion_tokens: 123, store: false, stream_options: { include_usage: true }, stream: true, messages: [{ role: "system", content: "시스템" }, { role: "user", content: "안녕" }] });
    expect(body.tools).toBeUndefined();
    expect((seen?.init.headers as Record<string, string>).authorization).toBe("Bearer " + KEY);
    expect(String(seen?.init.body)).not.toContain(KEY);
  });

  it.each(["low", "medium", "high"] as const)("추론 세기 %s는 설정 그대로 요청에 실린다", async (effort) => {
    let body: { reasoning_effort?: string } = {};
    const p = provider(async (_u, init) => { body = JSON.parse(String(init?.body)); return sseBody(["data: [DONE]"]); }, { reasoningEffort: effort });
    await collect(p.stream(request));
    expect(body.reasoning_effort).toBe(effort);
  });

  it("추론 세기 none은 reasoning_effort를 싣지 않는다 (추론 미지원 모델용)", async () => {
    let body: Record<string, unknown> = {};
    const p = provider(async (_u, init) => { body = JSON.parse(String(init?.body)); return sseBody(["data: [DONE]"]); }, { reasoningEffort: "none" });
    await collect(p.stream(request));
    expect("reasoning_effort" in body).toBe(false);
  });

  it("끝 조각에 종료 이유와 토큰 수를 싣고, 거절 글은 답 글로 흘린다", async () => {
    const lines = [
      "data: " + JSON.stringify({ choices: [{ delta: { refusal: "못 해용" } }] }),
      "data: " + JSON.stringify({ choices: [{ delta: {}, finish_reason: "length" }] }),
      "data: " + JSON.stringify({ choices: [], usage: { prompt_tokens: 11, completion_tokens: 7 } }),
      "data: [DONE]",
    ];
    const chunks = await collect(provider(async () => sseBody(lines)).stream(request));
    expect(chunks).toEqual([{ type: "text", text: "못 해용" }, { type: "done", finishReason: "length", usage: { promptTokens: 11, completionTokens: 7 } }]);
  });

  it("글 조각을 순서대로 흘리고 [DONE]에서 done (조각이 줄 중간에서 끊겨도)", async () => {
    const whole = delta("안녕") + "\n" + delta("하세용") + "\n" + "data: " + JSON.stringify({ choices: [{ delta: {} }] }) + "\n\ndata: [DONE]\n\n";
    const cut = whole.indexOf("하세") + 3;
    const enc = new TextEncoder();
    const res = new Response(new ReadableStream({ start: (c) => { c.enqueue(enc.encode(whole.slice(0, cut))); c.enqueue(enc.encode(whole.slice(cut))); c.close(); } }), { status: 200 });
    const chunks = await collect(provider(async () => res).stream(request));
    expect(chunks).toEqual([{ type: "text", text: "안녕" }, { type: "text", text: "하세용" }, { type: "done" }]);
  });

  it("글자가 end여도 끝으로 착각하지 않는다", async () => {
    const chunks = await collect(provider(async () => sseBody([delta("end"), "data: [DONE]"])).stream(request));
    expect(chunks).toEqual([{ type: "text", text: "end" }, { type: "done" }]);
  });

  it.each([429, 500, 503])("HTTP %i는 SERVICE_UNAVAILABLE", async (status) => {
    const p = provider(async () => new Response("{}", { status }));
    await expect(collect(p.stream(request))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it.each([400, 401, 404])("HTTP %i(설정 오류)는 INTERNAL이고 메시지에 키와 공급자 글이 없다", async (status) => {
    const p = provider(async () => new Response(JSON.stringify({ error: { code: "invalid_api_key", message: "Incorrect API key " + KEY } }), { status }));
    const error = await collect(p.stream(request)).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "INTERNAL" });
    expect(String((error as Error).message)).toContain("HTTP " + status);
    expect(String((error as Error).message)).toContain("invalid_api_key");
    expect(String((error as Error).message)).not.toContain(KEY);
  });

  it("연결 실패와 시간 초과는 SERVICE_UNAVAILABLE, 다시 시도하지 않는다 (fetch는 한 번)", async () => {
    let calls = 0;
    const failing = provider(async () => { calls += 1; throw new TypeError("fetch failed"); });
    await expect(collect(failing.stream(request))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(calls).toBe(1);
    const hanging = provider((_url, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))), { timeoutMs: 20 });
    await expect(collect(hanging.stream(request))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("시간 초과") });
  });

  it("[DONE] 없이 끊기면 온전한 답으로 치지 않는다", async () => {
    await expect(collect(provider(async () => sseBody([delta("반쪽")])).stream(request))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("스트림 중간 오류 프레임은 SERVICE_UNAVAILABLE", async () => {
    const p = provider(async () => sseBody([delta("a"), "data: " + JSON.stringify({ error: { code: "server_error" } })]));
    await expect(collect(p.stream(request))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("도구가 들어간 요청은 받지 않는다 (첫 버전은 대화만)", async () => {
    let called = false;
    const p = provider(async () => { called = true; return sseBody([]); });
    const withTool: LlmRequest = { ...request, tools: [{ name: "get_context", description: "d", inputSchema: {} }] };
    await expect(collect(p.stream(withTool))).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(collect(p.stream({ ...request, messages: [{ role: "tool", content: "x", toolCallId: "1" }] }))).rejects.toMatchObject({ code: "INTERNAL" });
    expect(called).toBe(false);
  });
});
