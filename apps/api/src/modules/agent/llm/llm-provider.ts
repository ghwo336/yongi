/**
 * 대화 모델 포트 (바꿔 끼우는 것: 녹화 응답, 실제 공급자). 공급자는 LLM_PROVIDER 설정값이 고른다 (Y-14, 코드에 모델 이름을 쓰지 않는다).
 * 공급자: `recorded`(녹화 응답, 테스트), `openai`(Y-20). 새 공급자를 더하면 .env.example과 secrets.md에 값을 더한다.
 */
export const LLM_PROVIDER = "LLM_PROVIDER_PORT";

/** 모델이 부른 도구 하나 (입력은 아직 검사 전이다: 루프가 도구마다 zod로 본다). */
export type LlmToolCall = { id: string; name: string; input: unknown };
/**
 * 대화 한 줄. `assistant`가 도구를 불렀으면 `toolCalls`가 있고, 그 호출마다 뒤에 `tool` 줄(`toolCallId`가 호출 id)이 온다.
 * 도구 호출과 결과 줄은 한 차례 안에만 있다 (chat이 모델에 주는 지난 대화는 글뿐이다).
 */
export type LlmMessage = { role: "user" | "assistant" | "tool"; content: string; toolCallId?: string; toolCalls?: readonly LlmToolCall[] };
export type LlmToolDef = { name: string; description: string; inputSchema: Record<string, unknown> };
export type LlmRequest = { system: string; messages: readonly LlmMessage[]; tools: readonly LlmToolDef[] };

/** 공급자가 알려 준 토큰 수 (글은 없다). */
export type LlmUsage = { promptTokens: number; completionTokens: number };

export type LlmChunk = { type: "text"; text: string } | ({ type: "tool_call" } & LlmToolCall) | { type: "done"; finishReason?: string; usage?: LlmUsage };

export interface LlmProvider {
  stream(request: LlmRequest): AsyncIterable<LlmChunk>;
}
