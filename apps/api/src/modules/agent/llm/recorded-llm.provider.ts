import { AppError } from "@yongi/shared";
import type { LlmChunk, LlmProvider, LlmRequest } from "./llm-provider";

/**
 * 녹화 하나: 마지막 사용자 말이 `when`에 맞으면 그 차례의 모델 답을 그대로 흘려 준다.
 * `chunks`는 모델을 한 번 부를 때의 조각이다. 도구를 부르는 차례는 `steps`로 쓴다: 모델을 n번째 부를 때 `steps[n]`을 흘려 준다
 * (n = 마지막 사용자 말 뒤에 쌓인 assistant 줄 수, 그래서 상태 없이 같은 입력이면 늘 같은 답이다).
 * `repeatLast`면 steps를 넘겨도 마지막 것을 되풀이한다 (도구 호출 상한 시험용).
 */
export type Recording = { when: string | RegExp; chunks?: readonly LlmChunk[]; steps?: readonly (readonly LlmChunk[])[]; repeatLast?: boolean };

/**
 * 녹화 응답 LlmProvider (테스트와 단계 1a). 네트워크도 모델도 없이 결정적으로 같은 조각을 돌려준다 (testing.md: LLM이 들어간 시험은 녹화로).
 * 맞는 녹화가 없으면 조용히 지어내지 않고 던진다. 부른 요청은 `requests`에 쌓여 시험이 도구 목록과 결과 줄을 볼 수 있다.
 */
export class RecordedLlmProvider implements LlmProvider {
  readonly requests: LlmRequest[] = [];

  constructor(private readonly recordings: readonly Recording[] = []) {}

  async *stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    this.requests.push(request);
    const lastUser = request.messages.map((m) => m.role).lastIndexOf("user");
    const last = lastUser < 0 ? "" : (request.messages[lastUser]?.content ?? "");
    const found = this.recordings.find((r) => (typeof r.when === "string" ? r.when === last : r.when.test(last)));
    if (found === undefined) throw new AppError("INTERNAL", "녹화된 응답이 없다 (녹화 LlmProvider)");
    const steps = found.steps ?? [found.chunks ?? []];
    const n = request.messages.slice(lastUser + 1).filter((m) => m.role === "assistant").length;
    const step = steps[found.repeatLast === true ? Math.min(n, steps.length - 1) : n];
    if (step === undefined) throw new AppError("INTERNAL", "녹화된 응답이 모자라다 (녹화 LlmProvider, 단계 " + n + ")");
    for (const chunk of step) yield chunk;
  }
}
