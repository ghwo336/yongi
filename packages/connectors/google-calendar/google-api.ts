// 구글 캘린더 읽기 호출 (events.list). 읽기 전용: 앞으로 7일, 기본 캘린더(primary). LLM에 가는 칸만 남기고 나머지는 버린다.
// 응답 본문, 토큰은 오류 글에 넣지 않는다. 구글을 부르는 곳은 이 파일 하나다 (시험은 fetch를 갈아 끼운다).
import { createHash } from "node:crypto";
import { kstDateToMs } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import type { CalendarItem } from "../core/types";

const SOURCE = "google-calendar" as const;
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
/** 한 번에 받는 일정 수 (7일 브리핑에 충분하다. 더 있으면 앞 쪽만, 시작 시각순). */
export const CALENDAR_MAX_EVENTS = 50;
/**
 * 구글이 돌려줄 칸을 줄인다 (`fields`): 설명, 첨부, 회의 링크, 참석자 이메일과 이름은 아예 받지 않는다. 참석자는 수만 센다.
 * (받지 않는 것이 거르는 것보다 낫다: 뒤에서 걸러도 메모리에는 있다.)
 */
const FIELDS = "items(id,status,summary,start(dateTime,date),end(dateTime,date),location,attendees(self))";

type GoogleTime = { dateTime?: unknown; date?: unknown };
type GoogleEvent = { id?: unknown; status?: unknown; summary?: unknown; start?: GoogleTime; end?: GoogleTime; location?: unknown; attendees?: unknown };

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>;

/** 기본은 전역 fetch (부를 때마다 읽어서 시험이 갈아 끼울 수 있다). */
const defaultFetch: FetchLike = (url, init) => fetch(url, init);

export function createGoogleCalendarFetcher(fetchImpl: FetchLike = defaultFetch) {
  return async function fetchItems(args: { accessToken: string; fromMs: number; toMs: number; signal: AbortSignal }): Promise<CalendarItem[]> {
    const url =
      EVENTS_URL +
      "?" +
      new URLSearchParams({
        timeMin: new Date(args.fromMs).toISOString(),
        timeMax: new Date(args.toMs).toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: String(CALENDAR_MAX_EVENTS),
        fields: FIELDS,
      }).toString();
    let res;
    try {
      res = await fetchImpl(url, { headers: { authorization: "Bearer " + args.accessToken }, signal: args.signal });
    } catch {
      throw new ConnectorError("UNAVAILABLE", "구글 캘린더에 닿지 않았다");
    }
    if (res.status === 401) throw new ConnectorError("AUTH_EXPIRED", "캘린더 연결이 거절되었다");
    if (!res.ok) throw new ConnectorError("UNAVAILABLE", "구글 캘린더가 지금 답하지 못한다");
    const body = (await res.json().catch(() => null)) as { items?: unknown } | null;
    if (body === null || (body.items !== undefined && !Array.isArray(body.items))) throw new ConnectorError("UNAVAILABLE", "캘린더 응답 모양이 다르다");
    const out: CalendarItem[] = [];
    for (const raw of (body.items ?? []) as GoogleEvent[]) {
      const item = toItem(raw);
      if (item !== undefined) out.push(item);
    }
    return out;
  };
}

/** 구글 일정 하나를 LLM용 칸으로 줄인다. 모양이 이상하거나 취소된 일정은 건너뛴다 (undefined). */
export function toItem(raw: GoogleEvent): CalendarItem | undefined {
  if (typeof raw !== "object" || raw === null || typeof raw.id !== "string" || raw.status === "cancelled") return undefined;
  const startMs = timeMs(raw.start);
  const endMs = timeMs(raw.end);
  if (startMs === undefined || endMs === undefined) return undefined;
  const title = typeof raw.summary === "string" && raw.summary.trim() !== "" ? raw.summary : "(제목 없음)";
  return {
    idHash: createHash("sha256").update(raw.id).digest("hex").slice(0, 32),
    title: { source: SOURCE, text: title },
    startMs,
    endMs: Math.max(endMs, startMs),
    ...(typeof raw.location === "string" && raw.location.trim() !== "" ? { location: { source: SOURCE, text: raw.location } } : {}),
    attendeeCount: Array.isArray(raw.attendees) ? raw.attendees.length : 0,
  };
}

/** `dateTime`(오프셋 포함 ISO) 또는 종일 일정의 `date`(YYYY-MM-DD, 한국 0시로 본다). */
function timeMs(t: GoogleTime | undefined): number | undefined {
  if (t === undefined || t === null) return undefined;
  if (typeof t.dateTime === "string") {
    const ms = Date.parse(t.dateTime);
    return Number.isFinite(ms) ? ms : undefined;
  }
  const m = typeof t.date === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(t.date) : null;
  if (m === null) return undefined;
  const ms = kstDateToMs(Number(m[1]), Number(m[2]), Number(m[3]));
  return Number.isFinite(ms) ? ms : undefined;
}
