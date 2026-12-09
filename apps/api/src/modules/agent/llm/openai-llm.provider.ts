import { AppError } from "@yongi/shared";
import { PHOTO_DATA_CLOSE, PHOTO_DATA_OPEN } from "./llm-provider";
import type { LlmChunk, LlmProvider, LlmRequest } from "./llm-provider";

/** OpenAI Chat Completions (스트리밍)로 대화하는 LlmProvider (Y-20). 이 파일만 OpenAI를 안다. 모델 이름은 설정(LLM_MODEL)에서만 온다 (Y-14). */
export type OpenAiOptions = {
  apiKey: string;
  model: string;
  /** 추론 세기 (LLM_REASONING_EFFORT, 설정이 기본 low로 채운다). */
  reasoningEffort: "omit" | "none" | "low" | "medium" | "high";
  /** 답 하나의 글 길이 상한 (LLM_MAX_OUTPUT_TOKENS). */
  maxOutputTokens: number;
  /** 기본 https://api.openai.com/v1 (시험과 프록시용으로만 바꾼다). */
  baseUrl?: string;
  /** 요청 하나의 전체 시간 상한 (기본 60초). 넘으면 SERVICE_UNAVAILABLE. */
  timeoutMs?: number;
  fetch?: typeof fetch;
};

export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const OPENAI_TIMEOUT_MS = 60_000;

const unavailable = (why: string): AppError => new AppError("SERVICE_UNAVAILABLE", "대화 모델에 닿지 못했다 (" + why + ")");

/**
 * 오류 대응 (공급자 오류 코드가 따로 없어 기존 코드에 맞춘다):
 * 429, 5xx, 시간 초과, 연결 끊김은 잠시 뒤 다시 하면 되는 일이라 SERVICE_UNAVAILABLE.
 * 그 밖 4xx(키 틀림, 모델 이름 틀림, 요청 틀림)는 사용자 원인이 아닌 배포 설정이라 INTERNAL (errors.md 결정).
 * 메시지에 키와 공급자 응답 글은 넣지 않는다 (상태 번호와 공급자 오류 코드 이름만).
 * 자동으로 다시 시도하지 않는다 (같은 답이 두 번 나가지 않게).
 */
export class OpenAiLlmProvider implements LlmProvider {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly doFetch: typeof fetch;

  constructor(private readonly options: OpenAiOptions) {
    this.baseUrl = (options.baseUrl ?? OPENAI_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? OPENAI_TIMEOUT_MS;
    this.doFetch = options.fetch ?? fetch;
  }

  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    // 도구는 허용 목록 안에서 agent 루프가 정해 준다 (CLAUDE.md 3). 이 공급자는 받은 목록을 그대로 function으로 싣는다.
    const messages: Record<string, unknown>[] = [{ role: "system", content: request.system }];
    for (const m of request.messages) {
      if (m.role === "tool") {
        if (m.toolCallId === undefined) throw new AppError("INTERNAL", "도구 결과 줄에 호출 id가 없다");
        messages.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content });
      } else if (m.role === "assistant" && m.toolCalls !== undefined && m.toolCalls.length > 0) {
        messages.push({
          role: "assistant",
          content: m.content === "" ? null : m.content,
          tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })),
        });
      } else if (m.role === "user" && m.images !== undefined && m.images.length > 0) {
        // 사진은 데이터 칸으로 감싼 그림 조각으로 (사용자 글은 칸 밖, 그대로). 그림은 data URL로 싣는다 (저장소 주소를 공급자에 내주지 않는다)
        messages.push({
          role: "user",
          content: [
            ...(m.content === "" ? [] : [{ type: "text", text: m.content }]),
            { type: "text", text: PHOTO_DATA_OPEN(m.images.length) },
            ...m.images.map((img) => ({ type: "image_url", image_url: { url: "data:" + img.mime + ";base64," + img.base64 } })),
            { type: "text", text: PHOTO_DATA_CLOSE },
          ],
        });
      } else {
        messages.push({ role: m.role, content: m.content });
      }
    }
    const tools = request.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }));

    let res: Response;
    try {
      res = await this.doFetch(this.baseUrl + "/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + this.options.apiKey },
        body: JSON.stringify({
          model: this.options.model,
          // omit은 추론을 모르는 모델용: 이 칸을 싣지 않는다. none은 그대로 보낸다 (도구를 쓰는 추론 모델은 Chat Completions에서 none이어야 한다)
          ...(this.options.reasoningEffort === "omit" ? {} : { reasoning_effort: this.options.reasoningEffort }),
          max_completion_tokens: this.options.maxOutputTokens,
          // 공급자에 대화를 저장하지 않게 한다 (safety/privacy.md)
          store: false,
          stream_options: { include_usage: true },
          messages,
          ...(tools.length === 0 ? {} : { tools, parallel_tool_calls: false }),
          stream: true,
        }),
        signal: request.signal === undefined ? AbortSignal.timeout(this.timeoutMs) : AbortSignal.any([AbortSignal.timeout(this.timeoutMs), request.signal]),
      });
    } catch (error) {
      throw unavailable(isTimeout(error) ? "시간 초과" : "연결 실패");
    }
    if (!res.ok) {
      const code = await errorCodeOf(res);
      const label = "HTTP " + res.status + (code === undefined ? "" : " " + code);
      if (res.status === 429 || res.status >= 500) throw unavailable(label);
      throw new AppError("INTERNAL", "대화 모델 설정 오류 (" + label + ")");
    }
    if (res.body === null) throw unavailable("빈 응답");

    const decoder = new TextDecoder();
    const state: ReadState = {};
    let buffer = "";
    try {
      for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(part, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, idx).replace(/\r$/, "");
          buffer = buffer.slice(idx + 1);
          const out = readLine(line, state);
          if (out?.end === true) {
            for (const call of finishToolCalls(state)) yield call;
            yield { type: "done", ...(state.finishReason === undefined ? {} : { finishReason: state.finishReason }), ...(state.usage === undefined ? {} : { usage: state.usage }) };
            return;
          }
          if (out?.text !== undefined) yield { type: "text", text: out.text };
        }
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw unavailable(isTimeout(error) ? "시간 초과" : "연결 끊김");
    }
    // [DONE] 없이 끝나면 끊긴 것이다 (반쪽 답을 온전한 답으로 저장하지 않는다)
    throw unavailable("답이 중간에 끊김");
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

async function errorCodeOf(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { error?: { code?: unknown; type?: unknown } };
    const code = body.error?.code ?? body.error?.type;
    return typeof code === "string" && /^[a-z0-9_.]{1,60}$/i.test(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

/** SSE 한 줄: 글 조각이면 text, 끝이면 end, 그 밖(주석, 빈 줄, 글 없는 조각)은 undefined. 중간 오류 프레임은 던진다. */
type PartialCall = { id: string; name: string; args: string };
type ReadState = { finishReason?: string; usage?: { promptTokens: number; completionTokens: number }; calls?: Map<number, PartialCall> };

/** 모인 도구 호출 조각을 호출 하나씩으로 (인자가 온전한 JSON이 아니면 input은 null: 루프가 형식 오류로 돌려보낸다). */
function finishToolCalls(state: ReadState): LlmChunk[] {
  const out: LlmChunk[] = [];
  for (const [, call] of [...(state.calls ?? new Map<number, PartialCall>())].sort((a, b) => a[0] - b[0])) {
    let input: unknown;
    try {
      input = call.args.trim() === "" ? {} : JSON.parse(call.args);
    } catch {
      input = null;
    }
    out.push({ type: "tool_call", id: call.id, name: call.name, input });
  }
  return out;
}

function readLine(line: string, state: ReadState): { text?: string; end?: boolean } | undefined {
  if (!line.startsWith("data:")) return undefined;
  const data = line.slice(5).trim();
  if (data === "[DONE]") return { end: true };
  let json: {
    choices?: { delta?: { content?: unknown; refusal?: unknown; tool_calls?: { index?: unknown; id?: unknown; function?: { name?: unknown; arguments?: unknown } }[] }; finish_reason?: unknown }[];
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } | null;
    error?: { code?: unknown };
  };
  try {
    json = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (json.error !== undefined) throw unavailable("공급자 오류");
  const usage = json.usage;
  if (usage && typeof usage.prompt_tokens === "number" && typeof usage.completion_tokens === "number") state.usage = { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens };
  const choice = json.choices?.[0];
  if (typeof choice?.finish_reason === "string") state.finishReason = choice.finish_reason;
  for (const part of choice?.delta?.tool_calls ?? []) {
    if (typeof part.index !== "number") continue;
    const calls = (state.calls ??= new Map<number, PartialCall>());
    const call = calls.get(part.index) ?? { id: "", name: "", args: "" };
    if (typeof part.id === "string") call.id = part.id;
    if (typeof part.function?.name === "string") call.name += part.function.name;
    if (typeof part.function?.arguments === "string") call.args += part.function.arguments;
    calls.set(part.index, call);
  }
  // 거절 글(refusal)도 사용자에게 보일 답 글이다
  const content = typeof choice?.delta?.content === "string" && choice.delta.content !== "" ? choice.delta.content : choice?.delta?.refusal;
  return typeof content === "string" && content !== "" ? { text: content } : undefined;
}
