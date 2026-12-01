/**
 * 대화 모델 포트 (바꿔 끼우는 것: 녹화 응답, 실제 공급자). 공급자는 LLM_PROVIDER 설정값이 고른다 (Y-14, 코드에 모델 이름을 쓰지 않는다).
 * 1a는 녹화 응답(`recorded`)만 있다. 실제 공급자는 그 구현을 만드는 커밋에서 .env.example과 secrets.md에 값을 더한다.
 */
export const LLM_PROVIDER = "LLM_PROVIDER_PORT";

export type LlmMessage = { role: "user" | "assistant" | "tool"; content: string; toolCallId?: string };
export type LlmToolDef = { name: string; description: string; inputSchema: Record<string, unknown> };
export type LlmRequest = { system: string; messages: readonly LlmMessage[]; tools: readonly LlmToolDef[] };

export type LlmChunk = { type: "text"; text: string } | { type: "tool_call"; id: string; name: string; input: unknown } | { type: "done" };

export interface LlmProvider {
  stream(request: LlmRequest): AsyncIterable<LlmChunk>;
}
