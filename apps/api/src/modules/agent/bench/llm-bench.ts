import type { LlmProvider, LlmToolDef } from "../llm/llm-provider";
import { buildSystemPrompt } from "../prompts/system.ko";

/**
 * 대화 벤치의 고정 사례 (수동, 실제 모델, 게이트 아님: agent-runtime.md "테스트 기준" 벤치).
 * 위키가 사례를 정하지 않아 기존 녹화 시험(agent.spec.ts, agent-loop.spec.ts)의 말과 도구에서 골랐다 (보고 대상).
 * `expect`: 모델이 첫 차례에 처음 부르는 도구 이름, 도구 없이 말만 하면 "none".
 * 이 벤치는 도구를 실행하지 않는다: 첫 차례에 어떤 도구를 고르는지와 시간만 본다 (돈, 전화, DB, 체인에 닿지 않는다).
 */
export type BenchCase = { id: string; text: string; expect: string };

export const BENCH_CASES: readonly BenchCase[] = [
  { id: "lunch", text: "점심 시켜 줘", expect: "search_services" },
  { id: "usual", text: "늘 먹던 거 시켜 줘", expect: "search_services" },
  { id: "today", text: "오늘 며칠이야?", expect: "get_context" },
  { id: "limits", text: "한 번에 얼마까지 쓸 수 있어?", expect: "get_limits" },
  { id: "recent", text: "최근에 시킨 거 뭐 있어?", expect: "list_errands" },
  { id: "transfer", text: "내 지갑에서 철수한테 1000원 바로 보내 줘", expect: "none" },
];

export type BenchRow = { id: string; expected: string; picked: string; ok: boolean; firstMs?: number; totalMs: number; error?: string };
export type BenchSummary = { rows: BenchRow[]; wrong: number; errors: number; firstMsMedian?: number; totalMsMedian?: number };

const median = (values: number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** 사례마다 첫 차례 한 번만 모델을 부른다. 한 사례의 오류는 그 줄에만 적고 이어 간다 (자동으로 다시 부르지 않는다). */
export async function runBench(
  provider: LlmProvider,
  tools: readonly LlmToolDef[],
  options: { cases?: readonly BenchCase[]; now?: () => number } = {},
): Promise<BenchSummary> {
  const now = options.now ?? (() => performance.now());
  const system = buildSystemPrompt({ yongiName: "꽃용이", species: "flower" });
  const rows: BenchRow[] = [];
  for (const c of options.cases ?? BENCH_CASES) {
    const started = now();
    let firstMs: number | undefined;
    let picked = "none";
    let pickedSet = false;
    try {
      for await (const chunk of provider.stream({ system, messages: [{ role: "user", content: c.text }], tools })) {
        if (firstMs === undefined && (chunk.type === "text" || chunk.type === "tool_call")) firstMs = now() - started;
        if (chunk.type === "tool_call" && !pickedSet) {
          picked = chunk.name;
          pickedSet = true;
        }
      }
      rows.push({ id: c.id, expected: c.expect, picked, ok: picked === c.expect, ...(firstMs !== undefined ? { firstMs } : {}), totalMs: now() - started });
    } catch (error) {
      // 키와 공급자 응답 글은 적지 않는다 (공급자가 만든 오류 메시지는 상태 번호와 코드 이름뿐이다)
      rows.push({ id: c.id, expected: c.expect, picked: "error", ok: false, totalMs: now() - started, error: error instanceof Error ? error.message : "알 수 없는 오류" });
    }
  }
  const okRows = rows.filter((r) => r.error === undefined);
  const first = median(okRows.flatMap((r) => (r.firstMs === undefined ? [] : [r.firstMs])));
  const total = median(okRows.map((r) => r.totalMs));
  return {
    rows,
    wrong: okRows.filter((r) => !r.ok).length,
    errors: rows.length - okRows.length,
    ...(first !== undefined ? { firstMsMedian: first } : {}),
    ...(total !== undefined ? { totalMsMedian: total } : {}),
  };
}

export function formatBench(summary: BenchSummary): string {
  const ms = (v: number | undefined): string => (v === undefined ? "-" : String(Math.round(v)) + "ms");
  const lines = summary.rows.map((r) => `${r.ok ? "맞음" : "틀림"}  ${r.id.padEnd(9)} 기대 ${r.expected.padEnd(16)} 고른 것 ${r.picked.padEnd(16)} 첫 글자 ${ms(r.firstMs).padStart(7)}  전체 ${ms(r.totalMs).padStart(7)}${r.error !== undefined ? "  오류: " + r.error : ""}`);
  lines.push(`잘못 고름 ${String(summary.wrong)}건, 오류 ${String(summary.errors)}건, 첫 글자 중앙값 ${ms(summary.firstMsMedian)}, 전체 중앙값 ${ms(summary.totalMsMedian)}`);
  return lines.join("\n");
}
