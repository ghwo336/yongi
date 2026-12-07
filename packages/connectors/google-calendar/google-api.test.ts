import { describe, expect, it } from "vitest";
import { makeCtx, TEST_NOW_MS } from "../core/testing";
import type { ConnectionHandle } from "../core/types";
import { createGoogleCalendar } from "./index";
import { createGoogleCalendarFetcher } from "./google-api";
import type { FetchLike } from "./google-api";

const range = { fromMs: TEST_NOW_MS, toMs: TEST_NOW_MS + 7 * 24 * 60 * 60 * 1000 };
const conn: ConnectionHandle = { connectionId: "c1", serviceId: "google-calendar", accessToken: "tok-1", expiresAtMs: TEST_NOW_MS + 60_000, scopes: [] };

function fake(status: number, body: unknown): { fetch: FetchLike; calls: { url: string; headers: Record<string, string> }[] } {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, headers: init.headers });
      return { status, ok: status >= 200 && status < 300, json: async () => body };
    },
  };
}
const make = (f: FetchLike) => createGoogleCalendar({ fetchItems: createGoogleCalendarFetcher(f) });
const read = (f: FetchLike) => make(f).read(range, makeCtx({ connection: conn }));

// 녹화한 응답 모양 (구글이 주는 칸을 일부러 많이 넣었다: 참석자 이메일, 설명, 회의 링크, 첨부)
const recorded = {
  items: [
    {
      id: "evt-1",
      status: "confirmed",
      summary: "송년회",
      start: { dateTime: "2026-12-11T19:00:00+09:00" },
      end: { dateTime: "2026-12-11T21:00:00+09:00" },
      location: "강남역 근처",
      attendees: [{ email: "a@example.com", displayName: "에이" }, { email: "b@example.com", self: true }],
      description: "비밀 메모",
      hangoutLink: "https://meet.google.com/x",
      attachments: [{ fileUrl: "https://drive.example/1" }],
    },
    { id: "evt-2", summary: "휴가", start: { date: "2026-12-12" }, end: { date: "2026-12-13" } },
    { id: "evt-3", status: "cancelled", summary: "취소됨", start: { dateTime: "2026-12-10T10:00:00+09:00" }, end: { dateTime: "2026-12-10T11:00:00+09:00" } },
    { id: "evt-4", start: { dateTime: "2026-12-10T10:00:00+09:00" } },
  ],
};

describe("google-calendar 읽기 (녹화 응답, 구글을 부르지 않는다)", () => {
  it("기본 캘린더, 7일, singleEvents와 startTime 순으로 묻고 토큰은 Authorization 머리글로만 보낸다", async () => {
    const f = fake(200, { items: [] });
    await read(f.fetch);
    const url = new URL(f.calls[0]?.url ?? "");
    expect(url.pathname).toBe("/calendar/v3/calendars/primary/events");
    expect(url.searchParams.get("singleEvents")).toBe("true");
    expect(url.searchParams.get("orderBy")).toBe("startTime");
    expect(url.searchParams.get("timeMin")).toBe(new Date(range.fromMs).toISOString());
    expect(url.searchParams.get("timeMax")).toBe(new Date(range.toMs).toISOString());
    expect(f.calls[0]?.headers["authorization"]).toBe("Bearer tok-1");
    expect(url.toString()).not.toContain("tok-1");
  });

  it("fields 값은 고정이다 (받을 칸이 늘면 이 시험이 알려 준다: 설명, 첨부, 회의 링크, 참석자 이메일과 이름은 없다)", async () => {
    const f = fake(200, { items: [] });
    await read(f.fetch);
    expect(new URL(f.calls[0]?.url ?? "").searchParams.get("fields")).toBe("items(id,status,summary,start(dateTime,date),end(dateTime,date),location,attendees(self))");
  });

  it("제목, 시각, 장소, 참석자 수만 남긴다 (이메일, 이름, 설명, 링크, 첨부는 칸이 없다)", async () => {
    const items = await read(fake(200, recorded).fetch);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: { source: "google-calendar", text: "송년회" },
      startMs: Date.parse("2026-12-11T10:00:00Z"),
      endMs: Date.parse("2026-12-11T12:00:00Z"),
      location: { source: "google-calendar", text: "강남역 근처" },
      attendeeCount: 2,
    });
    expect(items[0]?.idHash).toMatch(/^[0-9a-f]{32}$/);
    expect(items[0]?.idHash).not.toContain("evt-1");
    const dump = JSON.stringify(items);
    for (const leaked of ["example.com", "에이", "비밀 메모", "meet.google", "drive.example"]) expect(dump).not.toContain(leaked);
  });

  it("종일 일정(date)은 한국 0시에서 시작해 끝 날짜 0시까지, 장소 칸 없음, 참석자 0", async () => {
    const items = await read(fake(200, recorded).fetch);
    expect(items[1]).toMatchObject({ title: { text: "휴가" }, startMs: Date.UTC(2026, 11, 11, 15), endMs: Date.UTC(2026, 11, 12, 15), attendeeCount: 0 });
    expect(items[1]).not.toHaveProperty("location");
  });

  it("취소된 일정과 끝 시각이 없는 일정은 건너뛴다", async () => {
    const items = await read(fake(200, recorded).fetch);
    expect(items.map((i) => i.title.text)).toEqual(["송년회", "휴가"]);
  });

  it("summary가 없거나 공백이면 (제목 없음)", async () => {
    const mk = (summary?: string) => ({ id: "x", ...(summary === undefined ? {} : { summary }), start: { dateTime: "2026-12-11T19:00:00+09:00" }, end: { dateTime: "2026-12-11T20:00:00+09:00" } });
    expect((await read(fake(200, { items: [mk()] }).fetch))[0]?.title.text).toBe("(제목 없음)");
    expect((await read(fake(200, { items: [mk("  ")] }).fetch))[0]?.title.text).toBe("(제목 없음)");
  });

  it("items가 없으면 빈 목록, 배열이 아니면 UNAVAILABLE", async () => {
    expect(await read(fake(200, {}).fetch)).toEqual([]);
    await expect(read(fake(200, { items: "x" }).fetch)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(read(fake(200, { items: { a: 1 } }).fetch)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });

  it("401은 AUTH_EXPIRED, 403과 429와 500은 UNAVAILABLE, 네트워크 오류도 UNAVAILABLE (본문과 토큰은 오류 글에 없다)", async () => {
    await expect(read(fake(401, { error: { message: "tok-1" } }).fetch)).rejects.toMatchObject({ code: "AUTH_EXPIRED", message: expect.not.stringContaining("tok-1") });
    for (const status of [403, 429, 500]) await expect(read(fake(status, { error: { message: "tok-1" } }).fetch)).rejects.toMatchObject({ code: "UNAVAILABLE", message: expect.not.stringContaining("tok-1") });
    const boom: FetchLike = async () => { throw new Error("tok-1 down"); };
    await expect(read(boom)).rejects.toMatchObject({ code: "UNAVAILABLE", message: expect.not.stringContaining("tok-1") });
  });
});
