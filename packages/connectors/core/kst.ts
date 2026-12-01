// KST 입력 글('YYYY-MM-DD', 'HH:mm')과 UTC ms 사이 변환. 형식이 틀리면 undefined (외부 입력이라 던지지 않고 거른다).
import { kstDateToMs, kstParts } from "@yongi/shared";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseKstDate(date: string | undefined): number | undefined {
  const m = date === undefined ? null : DATE_RE.exec(date);
  if (!m) return undefined;
  const ms = kstDateToMs(Number(m[1]), Number(m[2]), Number(m[3]));
  return Number.isFinite(ms) ? ms : undefined;
}

/** 그 날 0시(KST)부터의 ms. */
export function parseKstTime(time: string | undefined): number | undefined {
  const m = time === undefined ? null : TIME_RE.exec(time);
  if (!m) return undefined;
  return (Number(m[1]) * 60 + Number(m[2])) * 60 * 1000;
}

export function kstStartMs(date: string | undefined, time: string | undefined): number | undefined {
  const d = parseKstDate(date);
  const t = parseKstTime(time);
  return d === undefined || t === undefined ? undefined : d + t;
}

export function formatKstHm(ms: number): string {
  const p = kstParts(ms);
  return String(p.hour).padStart(2, "0") + ":" + String(p.minute).padStart(2, "0");
}

export function formatKstYmd(ms: number): string {
  const p = kstParts(ms);
  return String(p.year) + "-" + String(p.month).padStart(2, "0") + "-" + String(p.day).padStart(2, "0");
}
