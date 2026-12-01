import { AppError } from "@yongi/shared";
import type { LlmChunk, LlmProvider, LlmRequest } from "./llm-provider";

/** 녹화 하나: 마지막 사용자 말이 `when`에 맞으면 `chunks`를 그대로 흘려 준다. */
export type Recording = { when: string | RegExp; chunks: readonly LlmChunk[] };

/**
 * 녹화 응답 LlmProvider (테스트와 단계 1a). 네트워크도 모델도 없이 결정적으로 같은 조각을 돌려준다 (testing.md: LLM이 들어간 시험은 녹화로).
 * 맞는 녹화가 없으면 조용히 지어내지 않고 던진다.
 */
export class RecordedLlmProvider implements LlmProvider {
  constructor(private readonly recordings: readonly Recording[] = []) {}

  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    const last = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const found = this.recordings.find((r) => (typeof r.when === "string" ? r.when === last : r.when.test(last)));
    if (found === undefined) throw new AppError("INTERNAL", "녹화된 응답이 없다 (녹화 LlmProvider)");
    for (const chunk of found.chunks) yield chunk;
  }
}
