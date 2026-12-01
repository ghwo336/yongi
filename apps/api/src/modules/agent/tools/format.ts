import { kstParts } from "@yongi/shared";

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const two = (n: number): string => String(n).padStart(2, "0");

/** 모델에 주는 시각 글 (KST): "2026-12-05 (토) 12:00". */
export function kstText(ms: number): string {
  const p = kstParts(ms);
  return p.year + "-" + two(p.month) + "-" + two(p.day) + " (" + (WEEKDAY[p.weekday] ?? "") + ") " + two(p.hour) + ":" + two(p.minute);
}
