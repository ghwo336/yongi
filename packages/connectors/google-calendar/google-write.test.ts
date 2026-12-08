import { describe, expect, it } from "vitest";
import type { ConnectionHandle } from "../core/types";
import { CALENDAR_WRITE_SCOPE, createGoogleCalendarWriter, eventIdForWrite } from "./google-write";
import type { CalendarEventDraft, WriteFetchLike } from "./google-write";

const conn = (scopes: string[] = [CALENDAR_WRITE_SCOPE]): ConnectionHandle => ({ connectionId: "c1", serviceId: "google-calendar", accessToken: "tok-1", expiresAtMs: 9e15, scopes });
const WRITE_ID = "0198a3c4-5b6d-7e8f-9a0b-1c2d3e4f5a6b";
const allDay: CalendarEventDraft = { writeId: WRITE_ID, title: "웃기", when: { allDay: true, startDate: "2026-12-12", endDateExclusive: "2026-12-13" } };
const timed: CalendarEventDraft = { writeId: WRITE_ID, title: "송년회", location: "강남 화로", when: { allDay: false, start: "2026-12-12T19:00", end: "2026-12-12T21:00" } };

function fake(status: number | "throw") {
  const calls: { url: string; method: string; headers: Record<string, string>; body: string }[] = [];
  const fetch: WriteFetchLike = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    if (status === "throw") throw new Error("tok-1 network down");
    return { status, ok: status >= 200 && status < 300, json: async () => ({}) };
  };
  return { calls, insert: createGoogleCalendarWriter(fetch) };
}
const run = (f: ReturnType<typeof fake>, draft = allDay, connection = conn()) => f.insert({ connection, draft, signal: new AbortController().signal });

describe("구글 캘린더 일정 만들기 (events.insert, 구글을 부르지 않는다)", () => {
  it("일정 id는 쓰기 id의 16진 32자이고 구글 id 모양(a-v, 숫자)이다", () => {
    expect(eventIdForWrite(WRITE_ID)).toBe("0198a3c45b6d7e8f9a0b1c2d3e4f5a6b");
    expect(eventIdForWrite(WRITE_ID)).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(() => eventIdForWrite("not-a-uuid")).toThrow();
  });

  it("종일 일정: primary 캘린더에 POST, 초대 메일 없음, 토큰은 머리글로만, 참석자 칸 없음", async () => {
    const f = fake(200);
    expect(await run(f)).toEqual({ kind: "created" });
    expect(f.calls).toHaveLength(1);
    const call = f.calls[0]!;
    expect(call.method).toBe("POST");
    const url = new URL(call.url);
    expect(url.pathname).toBe("/calendar/v3/calendars/primary/events");
    expect(url.searchParams.get("sendUpdates")).toBe("none");
    expect(call.headers["authorization"]).toBe("Bearer tok-1");
    expect(call.url).not.toContain("tok-1");
    const body = JSON.parse(call.body) as Record<string, unknown>;
    expect(body).toEqual({ id: "0198a3c45b6d7e8f9a0b1c2d3e4f5a6b", summary: "웃기", start: { date: "2026-12-12" }, end: { date: "2026-12-13" } });
    expect(body).not.toHaveProperty("attendees");
  });

  it("시각 일정: 한국 시각 오프셋과 장소", async () => {
    const f = fake(200);
    await run(f, timed);
    expect(JSON.parse(f.calls[0]!.body)).toMatchObject({
      summary: "송년회",
      location: "강남 화로",
      start: { dateTime: "2026-12-12T19:00:00+09:00", timeZone: "Asia/Seoul" },
      end: { dateTime: "2026-12-12T21:00:00+09:00", timeZone: "Asia/Seoul" },
    });
  });

  it("결과 가르기: 409는 이미 있음, 4xx는 확실한 거절, 5xx와 네트워크 오류는 결과 모름", async () => {
    expect(await run(fake(409))).toEqual({ kind: "exists" });
    for (const status of [400, 403, 404, 429]) expect(await run(fake(status))).toEqual({ kind: "rejected", status });
    for (const status of [500, 502, 503]) expect(await run(fake(status))).toEqual({ kind: "unknown" });
    expect(await run(fake("throw"))).toEqual({ kind: "unknown" });
  });

  it("401은 AUTH_EXPIRED (만들지 않았다). 쓰기 범위가 없으면 구글을 부르지 않는다", async () => {
    await expect(run(fake(401))).rejects.toMatchObject({ code: "AUTH_EXPIRED" });
    const f = fake(200);
    await expect(run(f, allDay, conn(["https://www.googleapis.com/auth/calendar.events.readonly"]))).rejects.toMatchObject({ code: "AUTH_EXPIRED" });
    expect(f.calls).toHaveLength(0);
  });

  it("스스로 다시 부르지 않는다 (한 번 호출, 한 번 요청)", async () => {
    for (const status of [500, 429, 403] as const) {
      const f = fake(status);
      await run(f);
      expect(f.calls).toHaveLength(1);
    }
  });

  it("오류 값에 토큰이 없다", async () => {
    const f = fake("throw");
    expect(JSON.stringify(await run(f))).not.toContain("tok-1");
  });
});
