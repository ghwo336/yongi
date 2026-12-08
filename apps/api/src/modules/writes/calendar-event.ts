import { AppError, DAY_MS, formatKstDate, formatKstTime, kstDateToMs, kstWeekdayName } from "@yongi/shared";
import type { CalendarEventDraft } from "@yongi/connectors";
import { z } from "zod";
import { sha256Hex } from "../../common/crypto";

/**
 * 일정 만들기(`create_event`)의 입력 검증, 정규화, 해시, 카드 글 (tool-grades.md, google-calendar.md).
 * 입력은 strict라 알려진 칸 밖은 모두 거절한다: 금액, 송금, 결제 같은 칸을 받을 자리가 없다 (CLAUDE.md 3, 4).
 * 참석자(초대)는 이 단계에 없다: 일정은 사용자 본인 캘린더에만 들어간다.
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/** 종일 일정 길이 상한, 시각 일정 길이 상한 (실수와 폭주를 막는다). */
export const MAX_ALL_DAY_DAYS = 14;
export const MAX_TIMED_HOURS = 24 * 3;

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    // 줄바꿈과 제어 문자는 카드 한 줄과 구글 제목에 맞지 않는다
    .refine((v) => ![...v].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f), { message: "제어 문자가 있다" });

function validDate(value: string): boolean {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number) as [number, number, number];
  const back = new Date(Date.UTC(y, m - 1, d));
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d;
}

const dateStr = z.string().regex(DATE).refine(validDate, { message: "없는 날짜다" });
const dateTimeStr = z
  .string()
  .regex(DATE_TIME)
  .refine((v) => validDate(v) && Number(v.slice(11, 13)) < 24 && Number(v.slice(14, 16)) < 60, { message: "없는 시각이다" });

export const AllDayEventParams = z.strictObject({
  title: text(100),
  allDay: z.literal(true).describe("하루종일이면 true"),
  startDate: dateStr.describe("시작 날짜(한국) YYYY-MM-DD"),
  endDate: dateStr.optional().describe("끝 날짜(한국, 그 날 포함) YYYY-MM-DD. 하루면 없다"),
  location: text(100).optional(),
});
export const TimedEventParams = z.strictObject({
  title: text(100),
  allDay: z.literal(false).describe("시각이 있으면 false"),
  start: dateTimeStr.describe("시작(한국 시각) YYYY-MM-DDTHH:mm"),
  end: dateTimeStr.describe("끝(한국 시각) YYYY-MM-DDTHH:mm"),
  location: text(100).optional(),
});
export const CreateEventParams = z.union([AllDayEventParams, TimedEventParams]);

/** 서버가 정규화해 저장하는 보낼 내용. 키 순서가 고정이라 같은 일정은 늘 같은 해시다. */
export type CalendarPayload =
  | { allDay: true; title: string; startDate: string; endDate: string; location?: string }
  | { allDay: false; title: string; start: string; end: string; location?: string };

const dayMs = (date: string): number => kstDateToMs(Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10)));
const timeMs = (value: string): number => dayMs(value) + Number(value.slice(11, 13)) * 3_600_000 + Number(value.slice(14, 16)) * 60_000;

/** 입력을 검사해 저장할 정규화 내용으로. 어긋나면 VALIDATION (모델에 오류로 돌아가 다시 채운다). */
export function normalizeCreateEvent(input: unknown): CalendarPayload {
  const parsed = CreateEventParams.safeParse(input);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.flatMap((i) => (i.code === "unrecognized_keys" ? i.keys : [i.path.join(".") || "(입력)"])))];
    throw new AppError("VALIDATION", "일정 입력이 맞지 않는다: " + fields.join(", "));
  }
  const p = parsed.data;
  const location = p.location === undefined ? {} : { location: p.location };
  if (p.allDay) {
    const endDate = p.endDate ?? p.startDate;
    const days = (dayMs(endDate) - dayMs(p.startDate)) / DAY_MS;
    if (days < 0) throw new AppError("VALIDATION", "끝 날짜가 시작보다 앞이다");
    if (days + 1 > MAX_ALL_DAY_DAYS) throw new AppError("VALIDATION", "종일 일정은 " + MAX_ALL_DAY_DAYS + "일까지다");
    return { allDay: true, title: p.title, startDate: p.startDate, endDate, ...location };
  }
  const span = timeMs(p.end) - timeMs(p.start);
  if (span <= 0) throw new AppError("VALIDATION", "끝 시각이 시작보다 늦어야 한다");
  if (span > MAX_TIMED_HOURS * 3_600_000) throw new AppError("VALIDATION", "일정은 " + MAX_TIMED_HOURS + "시간까지다");
  return { allDay: false, title: p.title, start: p.start, end: p.end, ...location };
}

/** 확인 토큰이 묶는 해시: 보낼 내용 전체 (행동 이름 포함). 서버가 저장된 내용에서 다시 계산한다. */
export function payloadHashOf(action: string, payload: unknown): string {
  return sha256Hex("write:v1:" + action + ":" + JSON.stringify(payload));
}

const sortedJson = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x !== null && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** 저장된 jsonb를 다시 검사해 payload로 (DB 값을 믿고 쓰지 않는다). 모양이 어긋나면 INTERNAL. */
export function payloadFromStored(stored: unknown): CalendarPayload {
  try {
    const p = normalizeCreateEvent(stored);
    // 정규화는 끝 날짜를 채우므로 저장 모양과 같아야 한다. jsonb는 키 순서를 바꿔 돌려주므로 순서 없이 비교하고, 해시는 정규화한 고정 순서 값으로 계산한다
    if (sortedJson(p) !== sortedJson(stored)) throw new Error("모양 다름");
    return p;
  } catch {
    throw new AppError("INTERNAL", "저장된 쓰기 내용이 맞지 않는다");
  }
}

/** 실제로 구글에 넣을 값. 종일 일정의 끝은 구글 규칙대로 그 다음 날 (포함하지 않는 끝). */
export function draftOf(writeId: string, p: CalendarPayload): CalendarEventDraft {
  const location = p.location === undefined ? {} : { location: p.location };
  if (p.allDay) {
    const end = new Date(dayMs(p.endDate) + DAY_MS + 9 * 3_600_000).toISOString().slice(0, 10);
    return { writeId, title: p.title, ...location, when: { allDay: true, startDate: p.startDate, endDateExclusive: end } };
  }
  return { writeId, title: p.title, ...location, when: { allDay: false, start: p.start, end: p.end } };
}

const dayText = (ms: number): string => formatKstDate(ms) + " " + kstWeekdayName(ms) + "요일";

/** 카드의 "언제" 줄 (서버 글): "12월 12일 토요일 하루종일", "12월 12일 토요일 오후 7:00 ~ 오후 9:00". */
export function whenText(p: CalendarPayload): string {
  if (p.allDay) {
    return p.startDate === p.endDate ? dayText(dayMs(p.startDate)) + " 하루종일" : dayText(dayMs(p.startDate)) + " ~ " + dayText(dayMs(p.endDate)) + " 하루종일";
  }
  const s = timeMs(p.start);
  const e = timeMs(p.end);
  if (p.start.slice(0, 10) === p.end.slice(0, 10)) return dayText(s) + " " + formatKstTime(s) + " ~ " + formatKstTime(e);
  return dayText(s) + " " + formatKstTime(s) + " ~ " + dayText(e) + " " + formatKstTime(e);
}
