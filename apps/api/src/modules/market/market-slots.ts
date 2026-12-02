/**
 * 만날 시각 글 읽기. 서버가 있는 곳의 시간대(TZ)와 상관없이 같은 값이 나온다 (Date.parse의 지역 시간 해석을 쓰지 않는다).
 * 받는 꼴: `2026-12-04T19:00`, `2026-12-04T19:00:30`, `2026-12-04T10:00:00.000Z`, `2026-12-04T19:00:00+09:00`.
 * 시차(Z, +09:00)가 없으면 한국 시간(KST, +09:00)으로 읽는다 (만나는 곳이 한국이다, market.md). 그 밖의 글은 받지 않는다.
 * 돌려주는 값은 UTC 기준 ms다.
 */
const SLOT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/;
const KST_OFFSET_MIN = 9 * 60;

export function parseSlot(text: string): number | null {
  const m = SLOT_RE.exec(text);
  if (m === null) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  const milli = m[7] === undefined ? 0 : Number(m[7].padEnd(3, "0"));
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return null;
  const utc = Date.UTC(year, month - 1, day, hour, minute, second, milli);
  const check = new Date(utc);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null; // 2월 30일 같은 날
  let offsetMin = KST_OFFSET_MIN;
  const zone = m[8];
  if (zone === "Z") offsetMin = 0;
  else if (zone !== undefined) {
    const hh = Number(zone.slice(1, 3));
    const mm = Number(zone.slice(4, 6));
    if (hh > 14 || mm > 59) return null;
    offsetMin = (zone.startsWith("-") ? -1 : 1) * (hh * 60 + mm);
  }
  return utc - offsetMin * 60_000;
}
