import { aokrwToWon } from "./aokrw";

const MAN = 10_000n;
const EOK = 100_000_000n;

function group(value: bigint): string {
  const digits = value.toString(10);
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 화면에 찍는 금액 하나. "9,000원". 원 아래는 버린다. 음수는 앞에 "-". */
export function formatWon(amountAokrw: bigint): string {
  const won = aokrwToWon(amountAokrw);
  if (won < 0n) {
    return "-" + group(-won) + "원";
  }
  return group(won) + "원";
}

/** 줄임 표기. "5만 원", "1만 2,000원", "1억 5,000만 원", "9,000원". 원 아래는 버린다. */
export function formatWonShort(amountAokrw: bigint): string {
  const won = aokrwToWon(amountAokrw);
  if (won < 0n) {
    return "-" + formatWonShort(-amountAokrw);
  }
  const eok = won / EOK;
  const man = (won % EOK) / MAN;
  const rest = won % MAN;
  const segments: string[] = [];
  if (eok > 0n) segments.push(group(eok) + "억");
  if (man > 0n) segments.push(group(man) + "만");
  if (segments.length === 0) {
    return group(rest) + "원";
  }
  if (rest > 0n) {
    return segments.join(" ") + " " + group(rest) + "원";
  }
  return segments.join(" ") + " 원";
}
