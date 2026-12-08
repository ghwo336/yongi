// google-calendar: 구글 캘린더 읽기 (SERVICE.md). 실제 호출은 google-api.ts, 연결(토큰)은 서버가 ctx.connection으로 넣는다.
// OAuth는 서버가 한다. 설정과 연결 토큰이 없으면 거절한다. 토큰은 저장하지 않는다 (ctx.connection으로만 받는다).
import { z } from "zod";
import { ConnectorError } from "../core/errors";
import { guard } from "../core/helpers";
import type { CalendarItem, ConnectorCtx, DataSourceConnector } from "../core/types";
import { createGoogleCalendarFetcher } from "./google-api";

const ID = "google-calendar" as const;
/** 모든 외부 호출의 시간 제한 (interface.md MUST: 기본 8초). */
export const CALENDAR_TIMEOUT_MS = 8000;

/** 설정의 읽기 함수가 준 값은 외부 입력이다: 칸이 계약(CalendarItem)과 다르면 쓰지 않는다. */
const CalendarItemSchema = z.object({
  idHash: z.string().min(1),
  title: z.object({ source: z.literal(ID), text: z.string() }),
  startMs: z.number().int(),
  endMs: z.number().int(),
  location: z.object({ source: z.literal(ID), text: z.string() }).optional(),
  attendeeCount: z.number().int().nonnegative(),
});

/** 실제 구현이 쓸 설정 자리. 비밀(클라이언트 시크릿)은 서버 설정에서만 오고 앱 번들에 두지 않는다. */
export type GoogleCalendarConfig = {
  /** 사용자 일정을 읽어 CalendarItem으로 줄이는 함수. 실제 Google Calendar 호출은 google-api.ts의 createGoogleCalendarFetcher. */
  fetchItems(args: { accessToken: string; fromMs: number; toMs: number; signal: AbortSignal }): Promise<unknown>;
};

export function createGoogleCalendar(config?: GoogleCalendarConfig): DataSourceConnector<CalendarItem> {
  return {
    id: ID,
    kinds: [],
    capabilities: ["dataSource"],

    async read(range, ctx: ConnectorCtx): Promise<CalendarItem[]> {
      guard(ctx);
      if (!config) throw new ConnectorError("UNAVAILABLE", "구글 캘린더 연결이 설정되지 않았다 (단계 6, OAuth 자격 증명 필요)");
      const conn = ctx.connection;
      if (!conn || conn.serviceId !== ID) throw new ConnectorError("AUTH_EXPIRED", "캘린더 연결이 없다");
      if (conn.expiresAtMs <= ctx.now.getTime()) throw new ConnectorError("AUTH_EXPIRED", "캘린더 연결이 만료되었다");
      if (!(range.fromMs < range.toMs)) throw new ConnectorError("NOT_FOUND", "읽을 기간이 맞지 않는다");
      const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(CALENDAR_TIMEOUT_MS)]);
      let items: unknown;
      try {
        items = await config.fetchItems({ accessToken: conn.accessToken, fromMs: range.fromMs, toMs: range.toMs, signal });
      } catch (e) {
        if (e instanceof ConnectorError) throw e;
        throw new ConnectorError("UNAVAILABLE", "캘린더를 읽지 못했다");
      }
      const parsed = z.array(CalendarItemSchema).safeParse(items);
      if (!parsed.success) throw new ConnectorError("UNAVAILABLE", "캘린더 응답이 계약과 다르다");
      return parsed.data;
    },
  };
}

/** 설정 없는 기본 인스턴스: read는 언제나 UNAVAILABLE. */
export const googleCalendar = createGoogleCalendar();

/** 실제 구글 호출을 쓰는 인스턴스 (서버가 등록한다). 토큰은 `ctx.connection`으로만 받는다. */
export const googleCalendarLive = createGoogleCalendar({ fetchItems: createGoogleCalendarFetcher() });
export { createGoogleCalendarFetcher } from "./google-api";
export { CALENDAR_WRITE_SCOPE, CALENDAR_WRITE_TIMEOUT_MS, createGoogleCalendarWriter, eventIdForWrite, googleCalendarWriter } from "./google-write";
export type { CalendarEventDraft, InsertOutcome, WriteFetchLike } from "./google-write";
