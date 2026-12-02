import { wonToAokrw } from "@yongi/shared";

/**
 * 중고 한계 가격(최저가, 최고가)을 사용자가 직접 쓴 말에서만 읽는다 (agent-runtime.md, market.md: 한계 가격은 모델이 정하지 않는다).
 * 모델은 이 값을 도구 입력으로 낼 수 없다 (입력 스키마에 칸이 없다): 서버가 사용자 말에서 글자 그대로 읽는다. 애매하면 읽지 않고(undefined) 사용자에게 묻게 한다.
 *
 * 읽는 금액은 원 단위 글자가 붙은 것만이다: "8만 원", "8.5만 원", "8만5천원", "1만 2,000원", "80,000원", "만원", "5천 원".
 * 날짜, 연도, 개수 같은 그냥 숫자("2026년 12월 20일", "3개")는 금액이 아니다.
 * 한계 가격 말(최저, 밑으로는, 이상은 받아야 / 최고, 까지, 이내, 넘으면 ...)이 그 금액에 가장 가까이 붙어 있어야 그 금액이다
 * (다른 금액에 더 가까운 말은 그 금액의 말이다). 말이 붙은 금액이 서로 다른 값 둘 이상이면 애매해서 읽지 않는다.
 * 가장 나중 말이 먼저다. 말 전체가 금액 하나뿐인 답("8만 원")도 쓴다.
 */
const UNIT_RE = /((?:\d[\d,]*(?:\.\d+)?\s*[만천]\s*)+)(\d[\d,]*)?\s*원?|(\d[\d,]*)\s*원|(?<![\d가-힣])([만천])\s*원/g;

type Amount = { won: bigint; start: number; end: number };

const scaled = (n: string, unit: bigint): bigint => {
  const [whole = "0", frac = ""] = n.replace(/,/g, "").split(".");
  const f = frac.slice(0, 4).padEnd(4, "0");
  return (BigInt(whole) * 10_000n + BigInt(f)) * unit / 10_000n;
};

/** 글 안의 원 단위 금액들 (원 정수, 자리). 단위 글자가 없는 숫자는 없다. */
export function amountsIn(text: string): Amount[] {
  const out: Amount[] = [];
  for (const m of text.matchAll(UNIT_RE)) {
    const start = m.index ?? 0;
    let won = 0n;
    if (m[1] !== undefined) {
      for (const t of m[1].matchAll(/(\d[\d,]*(?:\.\d+)?)\s*([만천])/g)) won += scaled(t[1] ?? "0", t[2] === "만" ? 10_000n : 1_000n);
      if (m[2] !== undefined) won += BigInt(m[2].replace(/,/g, ""));
    } else if (m[3] !== undefined) won = BigInt(m[3].replace(/,/g, ""));
    else won = m[4] === "만" ? 10_000n : 1_000n;
    if (won > 0n) out.push({ won, start, end: start + m[0].replace(/\s+$/, "").length });
  }
  return out;
}

const KEYWORDS = {
  floor: /최저|하한|밑으로|밑으론|아래로|아래론|이하로는|이하론|이상은 받|이상 받|못 팔|안 팔|안 판|그 밑/g,
  ceiling: /최고|상한|까지|이내|넘으면|넘게|이상은 안|못 사|안 사|안에서/g,
} as const;

export type LimitRole = keyof typeof KEYWORDS;
/** 금액과 말 사이가 이만큼 이내여야 붙은 말이다. */
const NEAR = 12;

/** 한 말에서 이 역할의 한계 가격 후보들 (서로 다른 값). 말이 가장 가까운 금액에 붙는다. */
function candidatesIn(text: string, role: LimitRole): bigint[] {
  const amounts = amountsIn(text);
  if (amounts.length === 0) return [];
  const bound = new Set<number>();
  for (const k of text.matchAll(KEYWORDS[role])) {
    const ks = k.index ?? 0;
    const ke = ks + k[0].length;
    // 가장 가까운 금액에 붙는다. 같은 거리의 금액이 둘이면 어느 쪽 말인지 알 수 없어 둘 다 후보다 (애매하면 읽지 않는다)
    const dists = amounts.map((a) => (ke <= a.start ? a.start - ke : ks >= a.end ? ks - a.end : 0));
    const bestDist = Math.min(...dists);
    if (bestDist <= NEAR) dists.forEach((d, i) => d === bestDist && bound.add(i));
  }
  return [...new Set([...bound].map((i) => (amounts[i] as Amount).won))];
}

/**
 * 사용자가 쓴 말들에서 한계 가격을 읽는다 (원 단위). 못 읽거나 애매하면 undefined (도구가 사용자에게 묻게 한다).
 * `texts`는 이 부탁이 시작된 뒤 사용자가 쓴 말들만 넘긴다 (다른 심부름의 말을 쓰지 않게, 부르는 쪽 책임).
 */
export function limitFromUserTexts(texts: readonly string[], role: LimitRole): bigint | undefined {
  for (const text of [...texts].reverse()) {
    const found = amountsIn(text);
    if (found.length === 0) continue;
    const c = candidatesIn(text, role);
    if (c.length === 1) return c[0];
    if (c.length > 1) return undefined;
    // 말 전체가 금액 하나뿐인 답 ("8만 원")
    const only = found[0];
    if (found.length === 1 && only !== undefined && /^(요|이야|이요|이에요|입니다|으로|로|야)?$/.test((text.slice(0, only.start) + text.slice(only.end)).replace(/[\s.,!?~]/g, ""))) return only.won;
  }
  return undefined;
}

/**
 * 한계 가격을 읽을 사용자 말: 가장 나중 몇 말뿐이다 (이 부탁이 시작된 뒤의 말. 대화 기록에서 심부름의 경계를 알 수 없어 최근 넷으로 자른다:
 * 지난 심부름의 "점심 1만 원 이내로" 같은 말이 이번 한계 가격이 되지 않게). 경계를 알려 주는 길이 생기면 그것으로 바꾼다 (보고 대상).
 */
export const LIMIT_TEXT_WINDOW = 4;
export const recentLimitTexts = (texts: readonly string[]): readonly string[] => texts.slice(-LIMIT_TEXT_WINDOW);

export const limitAokrw = (won: bigint): bigint => wonToAokrw(won);
