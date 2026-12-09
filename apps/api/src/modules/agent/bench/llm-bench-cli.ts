import { z } from "zod";
import { LLM_PROVIDERS, REASONING_EFFORTS } from "../../../config/env";
import { OpenAiLlmProvider } from "../llm/openai-llm.provider";
import { AgentToolRegistry } from "../tools/registry";
import { buildAgentTools } from "../tools";
import type { ToolDeps } from "../tools/tool";
import { formatBench, runBench } from "./llm-bench";

// `pnpm llm:bench`: 사람이 손으로 도는 실제 모델 벤치 (게이트 아님, verify와 test에 들어 있지 않다).
// LLM 설정(LLM_PROVIDER=openai, LLM_API_KEY, LLM_MODEL)이 없으면 돌지 않는다. 키는 출력하지 않는다.
const blank = (v: unknown): unknown => (typeof v === "string" && v.trim() === "" ? undefined : v);
const Env = z.object({
  LLM_PROVIDER: z.preprocess(blank, z.enum(LLM_PROVIDERS).optional()),
  LLM_API_KEY: z.preprocess(blank, z.string().optional()),
  LLM_MODEL: z.preprocess(blank, z.string().optional()),
  LLM_REASONING_EFFORT: z.preprocess(blank, z.enum(REASONING_EFFORTS).default("low")),
  LLM_MAX_OUTPUT_TOKENS: z.preprocess(blank, z.coerce.number().int().min(32).max(32000).default(400)),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error("llm:bench: LLM 환경 변수 오류\n" + parsed.error.issues.map((i) => String(i.path[0]) + ": " + i.message).join("\n"));
  process.exit(1);
}
const env = parsed.data;
const missing = [env.LLM_PROVIDER === "openai" ? undefined : "LLM_PROVIDER=openai", env.LLM_API_KEY === undefined ? "LLM_API_KEY" : undefined, env.LLM_MODEL === undefined ? "LLM_MODEL" : undefined].filter((v) => v !== undefined);
if (missing.length > 0 || env.LLM_API_KEY === undefined || env.LLM_MODEL === undefined) {
  console.error("llm:bench: 실제 모델 설정이 없어 돌지 않는다 (apps/api/.env에 " + missing.join(", ") + "). 녹화 모델(recorded)로는 벤치를 돌리지 않는다.");
  process.exit(1);
}

// 도구 정의만 필요하다 (실행하지 않는다): 서버 모듈 없이 이름, 설명, 입력 스키마만 읽는다
const registry = new AgentToolRegistry();
for (const tool of buildAgentTools({} as ToolDeps)) registry.register(tool);
const tools = registry.defs(new Set(registry.names().filter((name) => name !== "peer_answer" && name !== "peer_ask_owner" && name !== "peer_relay_answer")));

console.log(`llm:bench: 모델 ${env.LLM_MODEL}, 사례 여섯, 실제 호출 (돈, 전화, DB, 체인에 닿지 않는다)`);
const llm = new OpenAiLlmProvider({ apiKey: env.LLM_API_KEY, model: env.LLM_MODEL, reasoningEffort: env.LLM_REASONING_EFFORT, maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS });
console.log(formatBench(await runBench(llm, tools)));
