import { wonToAokrw } from "@yongi/shared";

/**
 * 중고 한계 가격(최저가, 최고가)을 사용자가 직접 쓴 말에서만 읽는다 (agent-runtime.md, market.md: 한계 가격은 모델이 정하지 않는다).
 * 모델은 이 값을 도구 입력으로 낼 수 없다 (입력 스키마에 칸이 없다): 서버가 사용자 말에서 글자 그대로 읽는다. 읽지 못하면 사용자에게 묻게 한다.
 * 읽는 금액: "8만 원", "8만5천원", "80,000원", "80000원". 한계 가격 말(최저, 밑으로는, 최고, 넘으면 ...)이 금액 가까이(앞뒤 14자)에 있거나,
 * 말 전체가 금액 하나뿐인 답("8만 원")만 쓴다. 공개 가격 같은 다른 금액은 쓰지 않는다. 가장 나중 말이 먼저다.
 */
const AMOUNT = /(\d{1,3}(?:,\d{3})+|\d+)\s*만\s*(?:(\d+)\s*천|(\d{1,4}))?\s*원?|(\d{1,3}(?:,\d{3})+|\d{4,})\s*원?/g;

const KEYWORDS = {
  floor: /최저|하한|밑으로|아래로|이하로는|이하론|못 팔|안 팔|안 판|내려가|그 밑/,
  ceiling: /최고|상한|넘으면|이상은 안|까지만|까지는|못 사|안 사|안에서|이내/,
} as const;

export type LimitRole = keyof typeof KEYWORDS;

/** 글 안의 금액들 (원 단위 정수). 위치와 같이 준다. */
export function amountsIn(text: string): { won: bigint; start: number; end: number }[] {
  const out: { won: bigint; start: number; end: number }[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    let won: bigint;
    if (m[4] !== undefined) won = BigInt(m[4].replace(/,/g, ""));
    else {
      const man = BigInt((m[1] ?? "0").replace(/,/g, "")) * 10_000n;
      const rest = m[2] !== undefined ? BigInt(m[2]) * 1_000n : m[3] !== undefined ? BigInt(m[3]) : 0n;
      won = man + rest;
    }
    if (won > 0n) out.push({ won, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

/** 사용자가 쓴 말들에서 한계 가격을 읽는다 (원 단위). 못 읽으면 undefined. */
export function limitFromUserTexts(texts: readonly string[], role: LimitRole): bigint | undefined {
  for (const text of [...texts].reverse()) {
    const found = amountsIn(text);
    if (found.length === 0) continue;
    for (let i = 0; i < found.length; i += 1) {
      const a = found[i];
      if (a === undefined) continue;
      // 이 금액에 붙은 말: 앞뒤 14자 안이되 다른 금액 자리는 넘지 않는다 ("공개 가격은 10만 원이고 8만 원 밑으로는"의 밑으로는은 8만 원의 말)
      const from = Math.max(found[i - 1]?.end ?? 0, a.start - 14);
      const to = Math.min(found[i + 1]?.start ?? text.length, a.end + 14);
      if (KEYWORDS[role].test(text.slice(from, to))) return a.won;
    }
    // 말 전체가 금액 하나뿐인 답 ("8만 원")
    const first = found[0];
    if (found.length === 1 && first !== undefined && /^(요|이야|이요|이에요|입니다|으로|로|야)?$/.test((text.slice(0, first.start) + text.slice(first.end)).replace(/[\s.,!?~]/g, ""))) return first.won;
  }
  return undefined;
}

export const limitAokrw = (won: bigint): bigint => wonToAokrw(won);
