// 구글 캘린더 일정 만들기 (events.insert). 서버가 사용자 확인 뒤에만, 저장된 내용으로만 부른다 (tool-grades.md). 모델은 이 길을 부르지 못한다.
// 일정 id는 쓰기 id(writeId)에서 만든다: 같은 쓰기가 두 번 들어가도 구글이 409로 막는다 (멱등). 자동 재시도는 없다 (호출한 쪽이 한 번만 부른다).
// 토큰, 응답 본문은 결과와 오류 글에 넣지 않는다. 구글을 부르는 쓰기는 이 파일 하나다.
import { ConnectorError } from "../core/errors";
import type { ConnectionHandle } from "../core/types";
import type { FetchLike } from "./google-api";

const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
/** 일정 만들기 범위. 연결이 이 범위를 받지 않았으면 부르지 않는다. */
export const CALENDAR_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
/** 이 시간 안에 못 받으면 결과를 모른다(unknown). 서버 감싸기의 8초보다 짧게 두어 먼저 끝낸다. */
export const CALENDAR_WRITE_TIMEOUT_MS = 7000;
const TIME_ZONE = "Asia/Seoul";

/** 구글 일정 id 모양: 소문자 a-v와 숫자 5~1024자. UUID에서 대시를 뺀 16진 32자가 그 모양이다. */
export function eventIdForWrite(writeId: string): string {
  const id = writeId.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(id)) throw new ConnectorError("NOT_FOUND", "쓰기 id 모양이 맞지 않는다");
  return id;
}

export type CalendarEventDraft = {
  writeId: string;
  title: string;
  location?: string;
  /** 종일: 날짜(YYYY-MM-DD)이고 끝 날짜는 그 날을 포함하지 않는 다음 날(구글 규칙). 시각: 한국 시각 `YYYY-MM-DDTHH:mm` */
  when: { allDay: true; startDate: string; endDateExclusive: string } | { allDay: false; start: string; end: string };
};

/**
 * 결과 네 가지. 사람 눈에 보이는 판단(보냄, 실패, 결과 모름)은 서버가 한다.
 * created: 만들어졌다. exists: 같은 id가 이미 있다(같은 쓰기가 앞서 들어갔다). rejected: 구글이 확실히 받지 않았다(4xx). unknown: 받았는지 모른다(시간 초과, 5xx, 네트워크).
 */
export type InsertOutcome = { kind: "created" } | { kind: "exists" } | { kind: "rejected"; status: number } | { kind: "unknown" };

const defaultFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => fetch(url, init);
export type WriteFetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => ReturnType<FetchLike>;

export function createGoogleCalendarWriter(fetchImpl: WriteFetchLike = defaultFetch) {
  return async function insertEvent(args: { connection: ConnectionHandle; draft: CalendarEventDraft; signal: AbortSignal }): Promise<InsertOutcome> {
    const { connection, draft } = args;
    if (!connection.scopes.includes(CALENDAR_WRITE_SCOPE)) throw new ConnectorError("AUTH_EXPIRED", "일정 만들기 권한이 없다");
    const body = {
      id: eventIdForWrite(draft.writeId),
      summary: draft.title,
      ...(draft.location === undefined ? {} : { location: draft.location }),
      ...(draft.when.allDay
        ? { start: { date: draft.when.startDate }, end: { date: draft.when.endDateExclusive } }
        : { start: { dateTime: draft.when.start + ":00+09:00", timeZone: TIME_ZONE }, end: { dateTime: draft.when.end + ":00+09:00", timeZone: TIME_ZONE } }),
    };
    let res;
    try {
      // 참석자가 없고 sendUpdates=none이라 아무에게도 초대 메일이 가지 않는다
      res = await fetchImpl(EVENTS_URL + "?sendUpdates=none&fields=id", {
        method: "POST",
        headers: { authorization: "Bearer " + connection.accessToken, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.any([args.signal, AbortSignal.timeout(CALENDAR_WRITE_TIMEOUT_MS)]),
      });
    } catch {
      return { kind: "unknown" };
    }
    // 401: 구글이 토큰을 받지 않았다 = 만들지 않았다. 호출한 쪽이 연결을 다시 확인한다
    if (res.status === 401) throw new ConnectorError("AUTH_EXPIRED", "캘린더 연결이 거절되었다");
    if (res.ok) return { kind: "created" };
    if (res.status === 409) return { kind: "exists" };
    if (res.status >= 400 && res.status < 500) return { kind: "rejected", status: res.status };
    return { kind: "unknown" };
  };
}

export const googleCalendarWriter = createGoogleCalendarWriter();
