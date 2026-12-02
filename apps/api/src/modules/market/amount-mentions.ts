import { aokrwToWon } from "@yongi/shared";

/**
 * 글에 나온 금액(원)을 모두 뽑는다: "81,234원", "81234", "8만1234원", "8만 1천 234", "8.1만", "팔만 천이백삼십사".
 * 용이끼리 말에서 자기 쪽 한계 가격(최저가, 최고가)이 새지 않게 막는 검사의 재료다 (answer, ask).
 * 정확히 같은 금액만 본다. 비슷한 금액(81,000)은 안 걸린다 (그것까지 막으면 가격 이야기를 아무것도 못 한다).
 */
const UNIT: Record<string, bigint> = { 억: 100_000_000n, 만: 10_000n, 천: 1_000n, 백: 100n };

/** "8.1" 같은 십진 글자에 단위를 곱한 원 단위 정수 (나누어떨어지는 만큼만). */
function scaled(num: string, unit: bigint): bigint | null {
  const [whole = "0", frac = ""] = num.split(".");
  const base = BigInt(whole === "" ? "0" : whole) * unit;
  if (frac === "") return base;
  const scale = 10n ** BigInt(frac.length);
  const part = BigInt(frac) * unit;
  return part % scale === 0n ? base + part / scale : null;
}

const KDIGIT: Record<string, bigint> = { 영: 0n, 공: 0n, 일: 1n, 이: 2n, 삼: 3n, 사: 4n, 오: 5n, 육: 6n, 칠: 7n, 팔: 8n, 구: 9n };
const KSMALL: Record<string, bigint> = { 십: 10n, 백: 100n, 천: 1000n };
const KBIG: Record<string, bigint> = { 만: 10_000n, 억: 100_000_000n };

/** 한글 수 읽기 ("팔만 천이백삼십사" = 81234). 한글 숫자와 단위 글자로만 이루어진 토막만 받는다. */
function parseKorean(text: string): bigint | null {
  let total = 0n;
  let section = 0n;
  let num: bigint | null = null;
  for (const ch of text) {
    if (KDIGIT[ch] !== undefined) num = KDIGIT[ch] as bigint;
    else if (KSMALL[ch] !== undefined) {
      section += (num ?? 1n) * (KSMALL[ch] as bigint);
      num = null;
    } else if (KBIG[ch] !== undefined) {
      section += num ?? 0n;
      total += (section === 0n ? 1n : section) * (KBIG[ch] as bigint);
      section = 0n;
      num = null;
    } else return null;
  }
  return total + section + (num ?? 0n);
}

export function amountsMentionedWon(raw: string): Set<bigint> {
  const text = raw.normalize("NFKC").replace(/\s+/g, " ");
  const found = new Set<bigint>();
  // 숫자 토막: 숫자(소수 가능)와 쉼표, 뒤에 억, 만, 천, 백 단위가 붙을 수 있다. 이어 붙은 토막은 합산도 한다 ("8만 1천 234").
  const run = /(\d[\d,]*(?:\.\d+)?)\s*([억만천백])?/g;
  const groups: bigint[][] = [[]];
  let last = -1;
  for (const m of text.matchAll(run)) {
    const idx = m.index ?? 0;
    const numText = (m[1] as string).replace(/,/g, "");
    const unit = m[2] === undefined ? 1n : (UNIT[m[2]] as bigint);
    const value = scaled(numText, unit);
    if (value === null) continue;
    found.add(value);
    // 앞 토막과 공백 하나 이하로 이어져 있고 단위가 작아지는 방향이면 같은 금액의 부분이다
    const adjacent = last >= 0 && idx - last <= 1;
    const g = groups[groups.length - 1] as bigint[];
    if (!adjacent && g.length > 0) groups.push([]);
    (groups[groups.length - 1] as bigint[]).push(value);
    last = idx + m[0].length;
  }
  for (const g of groups) if (g.length > 1) found.add(g.reduce((a, b) => a + b, 0n));
  // 한글 수
  for (const m of text.matchAll(/[영공일이삼사오육칠팔구십백천만억 ]+/g)) {
    const piece = m[0].replace(/ /g, "");
    if (piece === "") continue;
    const v = parseKorean(piece);
    if (v !== null) found.add(v);
  }
  return found;
}

/** 글에 이 금액(aokrw)이 원 단위로 그대로 나오는가. */
export function mentionsAmount(text: string, amountAokrw: bigint): boolean {
  const won = aokrwToWon(amountAokrw);
  if (won <= 0n) return false;
  return amountsMentionedWon(text).has(won);
}
